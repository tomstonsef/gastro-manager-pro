import "server-only";
import type { CurrentUser } from "@/lib/auth";
import { computeRecipeCost } from "@/lib/food-cost-rules";
import { loadRecipeGraph } from "@/lib/food-cost";
import { addIsoDays, mondayOf } from "@/lib/ops-rules";
import { canManageWolt } from "@/lib/permissions";
import { decimal, loadPhase2Settings, Phase2Error } from "@/lib/phase2";
import { isoDate, utcDate } from "@/lib/phase2-rules";
import { prisma } from "@/lib/prisma";
import { isWoltPayment } from "@/lib/weekly-result-rules";
import { allocatePeriodToWeek, commissionRateChanged, woltContribution, type WoltProfitRow } from "@/lib/wolt-profit-rules";

function assertReader(actor: CurrentUser) {
  if (!canManageWolt(actor.role)) throw new Phase2Error("Wolt zaradu vide vlasnik, administrator i voditelj.");
}

export async function loadWoltProfit(actor: CurrentUser, input: { week: string; brandId?: string | null }) {
  assertReader(actor);
  const weekFrom = mondayOf(input.week);
  const weekTo = addIsoDays(weekFrom, 6);
  const settings = await loadPhase2Settings(actor.companyId);
  const brands = await prisma.woltBrand.findMany({
    where: { companyId: actor.companyId, isActive: true },
    select: { id: true, name: true, commissionRate: true },
    orderBy: { name: "asc" },
  });
  const brandId = input.brandId?.trim() || null;
  const periods = await prisma.woltSettlementPeriod.findMany({
    where: {
      companyId: actor.companyId,
      periodTo: { gte: utcDate(addIsoDays(weekFrom, -10)) },
      periodFrom: { lte: utcDate(addIsoDays(weekTo, 10)) },
      ...(brandId ? { brandId } : {}),
    },
    orderBy: { periodFrom: "asc" },
  });
  const sales = await prisma.remarisItemSale.findMany({
    where: {
      companyId: actor.companyId,
      date: { gte: utcDate(weekFrom), lte: utcDate(weekTo) },
    },
  });
  const maps = await prisma.remarisArticleMap.findMany({ where: { companyId: actor.companyId } });
  const mapByKey = new Map(maps.map((row) => [row.articleKey, row]));
  const mapByCode = new Map(maps.filter((row) => row.articleCode).map((row) => [row.articleCode, row]));
  const recipes = await prisma.recipe.findMany({ where: { companyId: actor.companyId }, select: { id: true, brandId: true } });
  const recipeBrand = new Map(recipes.map((row) => [row.id, row.brandId]));
  const graph = await loadRecipeGraph(actor.companyId);

  const rows: WoltProfitRow[] = [];
  for (const brand of brands) {
    if (brandId && brand.id !== brandId) continue;
    let netRevenue = 0;
    let foodCostNet = 0;
    for (const sale of sales) {
      if (!isWoltPayment(sale.paymentType) && sale.paymentType.toLocaleLowerCase("hr-HR") !== "wolt") continue;
      const mapped = mapByCode.get(sale.articleCode) ?? mapByKey.get(sale.articleKey);
      const mappedBrand = mapped?.brandId ?? (mapped?.recipeId ? recipeBrand.get(mapped.recipeId) ?? null : null);
      if (mappedBrand && mappedBrand !== brand.id) continue;
      if (!mappedBrand && brands.length > 1) continue;
      netRevenue += decimal(sale.netAmount);
      if (mapped?.recipeId && graph.recipeMap.has(mapped.recipeId)) {
        foodCostNet += computeRecipeCost(mapped.recipeId, graph.recipeMap, graph.ingredientMap, 30).portionCost * decimal(sale.quantity);
      }
    }
    let commissionNet = 0;
    let feesNet = 0;
    for (const period of periods.filter((row) => row.brandId === brand.id)) {
      const from = isoDate(period.periodFrom);
      const to = isoDate(period.periodTo);
      commissionNet += allocatePeriodToWeek({ periodFrom: from, periodTo: to, weekFrom, weekTo, amount: decimal(period.commissionNet) });
      feesNet += allocatePeriodToWeek({
        periodFrom: from,
        periodTo: to,
        weekFrom,
        weekTo,
        amount: decimal(period.transactionFeeNet) + decimal(period.marketingAdsNet) + decimal(period.additionalFeesNet) + decimal(period.equipmentTabletNet),
      });
    }
    const money = woltContribution({ netRevenue, commissionNet, feesNet, foodCostNet });
    rows.push({
      brandId: brand.id,
      brandName: brand.name,
      weekFrom,
      weekTo,
      netRevenue: Math.round(netRevenue * 100) / 100,
      commissionNet: Math.round(commissionNet * 100) / 100,
      feesNet: Math.round(feesNet * 100) / 100,
      foodCostNet: Math.round(foodCostNet * 100) / 100,
      ...money,
    });
  }

  const alerts: { brandName: string; message: string }[] = [];
  for (const brand of brands) {
    const brandPeriods = periods.filter((row) => row.brandId === brand.id).sort((a, b) => isoDate(a.periodFrom).localeCompare(isoDate(b.periodFrom)));
    for (let index = 1; index < brandPeriods.length; index += 1) {
      const prev = decimal(brandPeriods[index - 1]!.effectiveCommissionPct);
      const current = decimal(brandPeriods[index]!.effectiveCommissionPct);
      if (commissionRateChanged(prev, current, settings.commissionAlertPp)) {
        alerts.push({
          brandName: brand.name,
          message: `${brand.name}: efektivna provizija ${prev.toLocaleString("hr-HR")} % → ${current.toLocaleString("hr-HR")} % (${isoDate(brandPeriods[index]!.periodFrom)}).`,
        });
      }
    }
    const latest = brandPeriods[brandPeriods.length - 1];
    if (latest && commissionRateChanged(decimal(brand.commissionRate), decimal(latest.effectiveCommissionPct), settings.commissionAlertPp)) {
      alerts.push({
        brandName: brand.name,
        message: `${brand.name}: ugovorena stopa ${decimal(brand.commissionRate).toLocaleString("hr-HR")} %, zadnji obračun ${decimal(latest.effectiveCommissionPct).toLocaleString("hr-HR")} %.`,
      });
    }
  }

  const notices = await prisma.woltCommissionNotice.findMany({
    where: { companyId: actor.companyId },
    orderBy: { emailDate: "desc" },
    take: 8,
  });

  return { weekFrom, weekTo, brands, brandId, rows, alerts, notices, settings };
}
