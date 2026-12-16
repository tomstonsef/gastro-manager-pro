export function ZapMark({ height = 28, title }: { height?: number; title?: string }) {
  return (
    <svg
      className="zap-mark"
      height={height}
      viewBox="0 0 637 229"
      role={title ? "img" : "presentation"}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <path
        fill="currentColor"
        d="M9 6H195L135 140H195V228H0L59 96H9Z"
      />
      <path fill="currentColor" d="M319 0L430 228H208Z" />
      <path
        fill="currentColor"
        d="M444 6H553L569 9L587 16L608 31L624 51L631 66L636 86V109L630 132L621 149L605 167L579 183L555 189H533L532 228H444Z"
      />
    </svg>
  );
}

export function BrandLockup({ height = 30 }: { height?: number }) {
  return (
    <div className="brand">
      <ZapMark height={height} title="ZAP" />
      <div>
        <strong>ZAP</strong>
        <span>MANAGER</span>
      </div>
    </div>
  );
}
