export function Pages({ data, query }: { data: { total: number; page: number; page_size: number }; query: URLSearchParams }) {
  const total = Math.ceil(data.total / data.page_size)
  if (total <= 1) return null
  function link(page: number) {
    const params = new URLSearchParams(query)
    params.set('page', String(page))
    return '?' + params
  }
  return <div className="paging">
    {data.page > 1 && <a className="secondary" href={link(data.page - 1)}>Назад</a>}
    <small>Страница {data.page} из {total}</small>
    {data.page < total && <a className="secondary" href={link(data.page + 1)}>Далее</a>}
  </div>
}
