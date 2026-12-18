import { useEffect, useState, type FormEvent } from 'react'
import { Button, Field, Notice } from './ui'
import { authClient, messageFor } from './auth'
import { categories, imageError, prepareProduct, units, type CompanyOption, type Product } from './products'

type FormProps = {
  client: ReturnType<typeof authClient>
  product?: Product
  company?: CompanyOption
  api: string
}

function PhotoField({ current }: { current?: string }) {
  const [file, setFile] = useState<File>()
  const [preview, setPreview] = useState<string>()
  const error = file && imageError(file)

  useEffect(() => {
    if (!file || error) {
      setPreview(undefined)
      return
    }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file, error])

  return <div className="photo-input">
    {(preview || current) && <img src={preview || current} alt="Предпросмотр фотографии товара" />}
    <label>Фотография
      <input name="image" type="file" aria-describedby="photo-help" aria-invalid={Boolean(error)} required={!current} accept="image/jpeg,image/png,image/webp"
        onChange={event => setFile(event.target.files?.[0])} />
      <small id="photo-help">JPEG, PNG или WebP до 5 МиБ и 16 Мп без анимации. {current && 'Без нового файла останется прежняя фотография.'}</small>
    </label>
    {error && <Notice>{error}</Notice>}
  </div>
}

export function ProductForm({ client, api, product, company }: FormProps) {
  const [options, setOptions] = useState<CompanyOption[]>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const chooseCompany = !product && !company

  useEffect(() => {
    if (chooseCompany) client.companies()
      .then(list => setOptions(list.filter(item => item.status === 'APPROVED')))
      .catch(cause => setError(messageFor(cause)))
  }, [client, chooseCompany])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const warning = prepareProduct(data, Boolean(product))
    if (warning) return setError(warning)
    setError('')
    setPending(true)
    try {
      const result = await client.saveProduct(data, product?.id)
      location.replace('/products/' + result.id)
    } catch (cause) {
      setError(messageFor(cause))
      setPending(false)
    }
  }

  return <>
    <h1>{product ? 'Редактирование товара' : 'Новый товар'}</h1>
    <form className="product-form" aria-busy={pending} method="post" encType="multipart/form-data" onSubmit={save}>
      {chooseCompany ? <label className="full">Производитель
        <select name="manufacturer_id" required defaultValue="">
          <option value="" disabled>{options ? 'Выберите компанию' : 'Загружаем компании…'}</option>
          {options?.map(option => <option value={option.id} key={option.id}>{option.company_name}</option>)}
        </select>
        {options?.length === 0 && <small>Нет подтверждённых производителей.</small>}
      </label> : <div className="full"><small>Производитель</small><h3>{product?.manufacturer_name ?? company?.company_name}</h3></div>}
      <Field label="Название товара" name="name" maxLength={160} required defaultValue={product?.name} />
      <Field label="Бренд" name="brand" maxLength={160} required defaultValue={product?.brand} />
      <label>Категория
        <select name="category" required defaultValue={product?.category ?? ''}>
          <option value="" disabled>Выберите категорию</option>
          {categories.map(value => <option key={value}>{value}</option>)}
        </select>
      </label>
      <Field label="Страна производства" name="country" maxLength={160} required defaultValue={product?.country} />
      <label>Штрихкод EAN-13
        <input name="barcode" inputMode="numeric" required defaultValue={product?.barcode} placeholder="13 цифр" />
      </label>
      <div className="measurement" role="group" aria-label="Объём или масса и единица измерения">
        <label>Объём или масса<input name="amount" inputMode="decimal" defaultValue={product?.amount ?? ''} /></label>
        <label>Единица
          <select name="unit" defaultValue={product?.unit ?? ''}>
            <option value="">—</option>
            {units.map(value => <option key={value}>{value}</option>)}
          </select>
        </label>
        <small>Укажите оба значения или оставьте оба поля пустыми.</small>
      </div>
      <label className="full">Описание<textarea name="description" rows={4} maxLength={4000} required defaultValue={product?.description} /></label>
      <PhotoField current={product ? new URL(product.image_url, api).href : undefined} />
      {product && <label>Статус
        <select name="status" defaultValue={product.status}>
          <option value="ACTIVE">Активный</option>
          <option value="ARCHIVED">В архиве</option>
        </select>
        <small>После архивирования карточка останется доступной по ссылке и в архиве.</small>
      </label>}
      {error && <div className="full"><Notice>{error}</Notice></div>}
      <div className="actions full">
        <Button loading={pending} disabled={chooseCompany && !options?.length}>
          {pending ? 'Сохраняем…' : product ? 'Сохранить' : 'Добавить товар'}
        </Button>
        <a href={product ? '/products/' + product.id : '/products'}>Отмена</a>
      </div>
    </form>
  </>
}
