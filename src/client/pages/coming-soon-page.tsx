export interface ComingSoonPageProps {
  title: string;
  description?: string;
}

export function ComingSoonPage({ title, description }: ComingSoonPageProps) {
  return (
    <main className="page" id="main-content">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Verified records preview</span>
          <h1>{title}</h1>
        </div>
      </div>
      <section className="state-card state-card--coming-soon">
        <span className="coming-soon-badge">Coming soon</span>
        <h2>{title} is not active in this verified-records preview.</h2>
        <p>{description ?? "This area will be enabled only when its data and workflow are ready to be shown honestly."}</p>
      </section>
    </main>
  );
}
