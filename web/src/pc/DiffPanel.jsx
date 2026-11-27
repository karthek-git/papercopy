/** Before/after view of the record: resource counts and the resources that will be (or were) added. */
export default function DiffPanel({ before, after, pending }) {
  const types = [...new Set([...Object.keys(before ?? {}), ...Object.keys(pending ?? {})])].sort();
  const count = (dump, type) => (dump?.[type] ?? []).length;
  return (
    <section className="card card--outlined">
      <h2>Record before and after</h2>
      <table className="diff">
        <thead>
          <tr><th>Resource</th><th>In record now</th><th>{after ? 'After writing' : 'Will be added'}</th></tr>
        </thead>
        <tbody>
          {types.map((type) => (
            <tr key={type}>
              <td>{type}</td>
              <td>{count(before, type)}</td>
              <td>{after ? count(after, type) : `+${(pending?.[type] ?? []).length}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
