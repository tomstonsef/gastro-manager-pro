# Faza 3 — priprema

Faza 2 ostavlja module odvojene da Faza 3 može nadograditi postojeće ulaze bez miješanja pravila.

## Što Faza 3 treba

- Menu engineering: koristi `RemarisItemSale`, `RemarisArticleMap`, `Recipe` i neto cijene iz Faze 1.
- Alergeni: nova tablica uz `FoodIngredient` / `Recipe`, bez izmjene izračuna troška.
- Mobilna inventura i prijava na sat: postojeći `Stocktake` i `TimeEntry`; Faza 2 već ima brzi unos otpada na `/waste`.
- eRačun uvoz: odvojeno od `PurchaseOrder`. Narudžbenica ostaje interni dokument s odobrenjem.
- Tjedni sažetak upozorenja: čita `loadLabourWarnings`, food cost odstupanje, nisku zalihu, Wolt alarm provizije i tjedni otpad.

## Što Faza 2 namjerno ne radi

- Ne šalje narudžbe dobavljačima.
- Ne uvozi produkcijske podatke.
- Ne mijenja evidenciju radnog vremena izvan Pravilnika NN 55/24.
