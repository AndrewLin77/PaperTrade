// EmptyPricesNotice — shown instead of the overview when no prices have been imported (spec 2.7).
export default function EmptyPricesNotice() {
  return (
    <section className="card notice" role="status">
      <h2>No closing prices yet</h2>
      <p>
        No prices have been imported, so there is no market overview to show. Once the daily price
        import has run, the indexes, sectors and top movers appear here.
      </p>
    </section>
  );
}
