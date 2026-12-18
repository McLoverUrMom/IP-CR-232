import { useEffect, useState } from 'react'
import { ApiError, authClient, messageFor, type User } from './auth'
import type { Manufacturer } from './manufacturer'
import { ProductForm } from './product-form'
import { canManage, catalogQuery, categories, validBarcode, type Catalog, type Product } from './products'
import { Empty, Loader, Notice } from './ui'
import { Pages } from './pages'
import './catalog.scss'

type Props = {
  client: ReturnType<typeof authClient>
  api: string
  page: string
  user: User | null
}

function Warning() {
  return <aside className="ean-note">
    <svg width="24" height="24" viewBox="0 0 24 24" stroke="currentColor" fill="none" aria-hidden="true">
      <path d="M2 4v16m4-16v12M9 4v12m6-12v12m3-12v16m4-16v16M5 19h11" strokeWidth="1.6" />
      <path d="M12 4v12" strokeWidth="3" />
    </svg>
    EAN-13 идентифицирует товар. Подлинность конкретного экземпляра по этому штрихкоду подтвердить нельзя.
  </aside>
}

function measure(product: Product) {
  return product.amount ? Number(product.amount).toLocaleString('ru-RU') + ' ' + product.unit : ''
}

function ProductList({ api, client, manage }: Pick<Props, 'api' | 'client'> & { manage: boolean }) {
  const [data, setData] = useState<Catalog>()
  const [error, setError] = useState('')
  const query = catalogQuery(location.search)
  const q = query.get('q') ?? ''

  useEffect(() => {
    client.catalog(catalogQuery(location.search)).then(setData).catch(cause => setError(messageFor(cause)))
  }, [client])


  return <>
    <div className="controls">
      <h1>Каталог продукции</h1>
      {manage && <a className="primary" href="/products/new">Добавить товар</a>}
    </div>
    <form role="search" aria-label="Каталог продукции" className="product-search" action="/products" method="get">
      <label className="search-text">Название или EAN-13
        <input type="search" name="q" maxLength={160} defaultValue={q} placeholder="Найти товар" />
      </label>
      <label>Категория
        <select name="category" defaultValue={query.get('category') ?? ''}>
          <option value="">Все категории</option>
          {categories.map(value => <option key={value}>{value}</option>)}
        </select>
      </label>
      <label>Производитель
        <select name="manufacturer_id" key={String(Boolean(data))} defaultValue={query.get('manufacturer_id') ?? ''}>
          <option value="">Все производители</option>
          {data?.manufacturers.map(item => <option key={item.id} value={item.id}>{item.company_name}</option>)}
        </select>
      </label>
      <label>Статус
        <select name="status" defaultValue={query.get('status') ?? 'ACTIVE'}>
          <option value="ACTIVE">Активные</option>
          <option value="ARCHIVED">В архиве</option>
        </select>
      </label>
      <div className="search-actions">
        <button>Найти</button>
        <a href="/products">Сбросить</a>
      </div>
    </form>
    <Warning />
    {error ? <Notice>{error}</Notice> : !data ? <Loader>Загружаем каталог…</Loader> : <>
      <div className="controls">
        <h2>{query.get('status') === 'ARCHIVED' ? 'Архив' : 'Товары'} · {data.total}</h2>
      </div>
      {!data.items.length ? <Empty>
        <h3>Товары не найдены</h3>
        {location.search && <a href="/products">Показать все активные товары</a>}
      </Empty> : <div className="cards">
        {data.items.map(item => <a key={item.id} className="product" href={'/products/' + item.id + location.search}>
          <img src={new URL(item.image_url, api).href} alt="" loading="lazy" />
          <div>
            <small>{item.brand}</small>
            <h3>{item.name}</h3>
            <span>{[item.category, measure(item)].filter(Boolean).join(' · ')}</span>
          </div>
        </a>)}
      </div>}
      <Pages data={data} query={query} />
    </>}
  </>
}

function Details({ product, api, manage, owner }: { product: Product; api: string; manage: boolean; owner: boolean }) {
  return <>
    <div className="product-detail">
      <img src={new URL(product.image_url, api).href} alt={product.name} />
      <div>
        <div className="controls">
          <strong>{product.brand}</strong>
          {product.status === 'ARCHIVED' ? <span className="badge">В архиве</span>
            : <span className="badge online">Активный</span>}
        </div>
        <h1>{product.name}</h1>
        <p>{product.description}</p>
        <dl>
          <dt>Производитель</dt><dd>{product.manufacturer_name}</dd>
          <dt>Категория</dt><dd>{product.category}</dd>
          <dt>Страна производства</dt><dd>{product.country}</dd>
          {product.amount && <><dt>Объём или масса</dt><dd>{measure(product)}</dd></>}
          <dt>Штрихкод EAN-13</dt><dd>{product.barcode}</dd>
          <dt>Дата регистрации</dt><dd>{new Date(product.created_at).toLocaleDateString('ru-RU')}</dd>
        </dl>
        {manage && <div className="actions">
          <a className="primary" href={'/products/' + product.id + '/edit'}>Редактировать</a>
          {owner && <a className="secondary" href={'/batches?product_id=' + product.id}>Партии товара</a>}
        </div>}
      </div>
    </div>
    <Warning />
  </>
}

export function Products({ client, user, page, api }: Props) {
  const [company, setCompany] = useState<Manufacturer | null>()
  const [product, setProduct] = useState<Product>()
  const [error, setError] = useState('')
  const [missing, setMissing] = useState(false)
  const creating = page === '/products/new'
  const editing = page.endsWith('/edit')
  const listing = page === '/products'

  useEffect(() => {
    if (user?.role !== 'MANUFACTURER') return
    let latest = 0
    async function checkAccess() {
      const request = ++latest
      try {
        const result = await client.myCompany(true)
        if (request === latest) setCompany(result)
      } catch (cause) {
        if (request !== latest) return
        setCompany(null)
        if (!(cause instanceof ApiError && cause.status === 403)) setError(messageFor(cause))
      }
    }
    checkAccess()
    window.addEventListener('focus', checkAccess)
    return () => window.removeEventListener('focus', checkAccess)
  }, [client, user])

  useEffect(() => {
    if (creating || listing) return
    const [, , id, code] = page.split('/')
    if (id === 'barcode' && !validBarcode(code)) {
      setError('Некорректный штрихкод EAN-13.')
      return
    }
    const request = id === 'barcode' ? client.barcode(code) : client.product(id)
    request.then(item => {
      setProduct(item)
      document.title = (editing ? 'Редактирование товара' : item.name) + ' — PAS'
    }).catch(cause => {
      if (cause instanceof ApiError && cause.status === 404) {
        setMissing(true)
        document.title = 'Товар не найден — PAS'
      } else setError(messageFor(cause))
    })
  }, [client, creating, editing, listing, page])

  const manage = canManage(user, company ?? null, product)
  const loading = (!listing && !creating && !product)
    || ((editing || creating) && user?.role === 'MANUFACTURER' && company === undefined)

  return <section className="catalog">
    <div className="controls catalog-links">
      {listing ? <a href="/">← Главная</a> : <a href={'/products' + location.search}>← Каталог</a>}
      {user ? <a href="/profile">Мой профиль</a> : <a href="/login">Войти</a>}
    </div>
    {error && <Notice>{error}</Notice>}
    {missing ? <Empty>
      <h1>Товар не найден</h1>
      <p>Проверьте ссылку или найдите товар по названию или штрихкоду.</p>
      <a className="primary" href="/products">Открыть каталог</a>
    </Empty> : loading ? !error && <Loader>Загружаем данные…</Loader>
      : listing ? <ProductList client={client} api={api} manage={manage} />
      : editing || creating ? manage
        ? <ProductForm product={product} company={company ?? undefined} api={api} client={client} />
        : <Notice>У вас нет доступа к управлению этим товаром.</Notice>
      : product && <Details product={product} api={api} manage={manage} owner={user?.role === 'MANUFACTURER'} />}
  </section>
}
