export interface DataStatusBannerProps {
  status: "trusted" | "synthetic";
}

export function DataStatusBanner({ status }: DataStatusBannerProps) {
  if (status !== "synthetic") return null;
  return (
    <div className="data-status-banner" role="status">
      <strong>Sample data — not live NLA results</strong>
      <span>This preview is testing the verified-record workflow only.</span>
    </div>
  );
}
