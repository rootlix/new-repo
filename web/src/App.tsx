import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useNavigate,
  useParams,
} from 'react-router-dom'
import { ApiError, api, formatMoney, type Product } from '@/lib/api'

const qc = new QueryClient({
  defaultOptions: { queries: { staleTime: 5000, refetchOnWindowFocus: false } },
})

type BagLine = { product: Product; quantity: number }

type WizardStep = 'pick' | 'bag' | 'identify'

function useBag() {
  const [lines, setLines] = useState<BagLine[]>([])
  return useMemo(
    () => ({
      lines,
      toggle: (product: Product) =>
        setLines((curr) => {
          if (curr.some((l) => l.product.id === product.id)) {
            return curr.filter((l) => l.product.id !== product.id)
          }
          return [...curr, { product, quantity: 1 }]
        }),
      setQty: (productId: string, quantity: number) =>
        setLines((curr) =>
          curr
            .map((l) => (l.product.id === productId ? { ...l, quantity } : l))
            .filter((l) => l.quantity > 0),
        ),
      has: (productId: string) => lines.some((l) => l.product.id === productId),
      clear: () => setLines([]),
      count: lines.reduce((n, l) => n + l.quantity, 0),
    }),
    [lines],
  )
}

function TopBar({ bagCount }: { bagCount: number }) {
  return (
    <header className="sticky top-0 z-20 border-b-4 border-edge bg-band text-paper">
      <div className="mx-auto flex max-w-xl items-center justify-between gap-3 px-4 py-4">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.4em] text-mark">unit 07</p>
          <Link to="/" className="font-display text-3xl uppercase leading-none">
            Fieldkit
          </Link>
        </div>
        <Link
          to="/orders"
          className="border-2 border-mark px-3 py-2 text-xs font-bold uppercase tracking-wide text-mark"
        >
          Tickets
          {bagCount > 0 ? <span className="ml-2 text-paper">· bag {bagCount}</span> : null}
        </Link>
      </div>
    </header>
  )
}

function StepRail({
  step,
  onStep,
  canBag,
  canIdentify,
}: {
  step: WizardStep
  onStep: (s: WizardStep) => void
  canBag: boolean
  canIdentify: boolean
}) {
  const steps: Array<{ id: WizardStep; label: string; enabled: boolean }> = [
    { id: 'pick', label: '1 Pick', enabled: true },
    { id: 'bag', label: '2 Bag', enabled: canBag },
    { id: 'identify', label: '3 ID', enabled: canIdentify },
  ]
  return (
    <div className="mb-6 flex gap-2">
      {steps.map((s) => (
        <button
          key={s.id}
          type="button"
          disabled={!s.enabled}
          onClick={() => onStep(s.id)}
          className={[
            'flex-1 border-2 border-edge py-2 text-xs font-bold uppercase tracking-wide disabled:opacity-30',
            step === s.id ? 'bg-mark' : 'bg-paper',
          ].join(' ')}
        >
          {s.label}
        </button>
      ))}
    </div>
  )
}

function BuildFlow() {
  const bag = useBag()
  const navigate = useNavigate()
  const [step, setStep] = useState<WizardStep>('pick')
  const [email, setEmail] = useState('priya.shah@example.com')
  const [coupon, setCoupon] = useState('')
  const [lookup, setLookup] = useState('')

  const products = useQuery({ queryKey: ['products'], queryFn: api.getProducts })
  const customer = useQuery({
    queryKey: ['customer', lookup],
    queryFn: () => api.getCustomerByEmail(lookup),
    enabled: lookup.length > 3,
    retry: false,
  })
  const create = useMutation({
    mutationFn: api.createOrder,
    onSuccess: (order) => {
      bag.clear()
      setStep('pick')
      navigate(`/orders/${order.id}`)
    },
  })

  return (
    <>
      <TopBar bagCount={bag.count} />
      <div className="mx-auto max-w-xl px-4 py-6">
      <div>
        <h1 className="font-display text-4xl uppercase leading-none sm:text-5xl">
          Build run
        </h1>
        <p className="mt-2 text-sm text-fade">
          One linear board — pick gear, confirm bag, identify, create ticket.
        </p>
      </div>

      <div className="mt-6">
        <StepRail
          step={step}
          onStep={setStep}
          canBag={bag.lines.length > 0}
          canIdentify={bag.lines.length > 0}
        />
      </div>

      {step === 'pick' ? (
        <section className="space-y-3">
          {products.isLoading ? <p className="text-fade">Loading kit…</p> : null}
          {products.isError ? (
            <p className="text-bad">{(products.error as Error).message}</p>
          ) : null}
          <ul className="space-y-2">
            {(products.data ?? []).map((p) => {
              const selected = bag.has(p.id)
              const blocked = p.inStock <= 0 && !p.allowSellingWhenOutOfStock
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    disabled={blocked}
                    onClick={() => bag.toggle(p)}
                    className={[
                      'flex w-full items-start gap-3 border-2 border-edge px-3 py-3 text-left disabled:opacity-40',
                      selected ? 'bg-mark' : 'bg-paper',
                    ].join(' ')}
                  >
                    <span
                      className={[
                        'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center border-2 border-edge text-[10px] font-bold',
                        selected ? 'bg-ink text-mark' : 'bg-wash',
                      ].join(' ')}
                    >
                      {selected ? '✓' : ''}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold">{p.name}</span>
                      <span className="block text-sm text-fade">{p.shortDescription}</span>
                      <span className="mt-1 block text-sm font-semibold">
                        {p.priceList.gbpMinor != null
                          ? formatMoney(p.priceList.gbpMinor, 'GBP')
                          : '—'}
                        <span className="ml-2 font-normal text-fade">qty {p.inStock}</span>
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          <button
            type="button"
            disabled={bag.lines.length === 0}
            className="h-12 w-full border-2 border-edge bg-ink font-bold uppercase tracking-wide text-mark disabled:opacity-40"
            onClick={() => setStep('bag')}
          >
            Review bag ({bag.count}) →
          </button>
        </section>
      ) : null}

      {step === 'bag' ? (
        <section className="space-y-4">
          <ul className="border-2 border-edge bg-wash">
            {bag.lines.map((line) => (
              <li
                key={line.product.id}
                className="flex items-center justify-between gap-3 border-b-2 border-edge px-3 py-3 last:border-b-0"
              >
                <div>
                  <p className="font-bold">{line.product.name}</p>
                  <button
                    type="button"
                    className="text-xs font-semibold uppercase text-bad underline"
                    onClick={() => bag.toggle(line.product)}
                  >
                    remove
                  </button>
                </div>
                <input
                  type="number"
                  min={1}
                  className="h-10 w-16 border-2 border-edge bg-paper px-2"
                  value={line.quantity}
                  onChange={(e) =>
                    bag.setQty(line.product.id, Number(e.target.value) || 1)
                  }
                />
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <button
              type="button"
              className="h-12 flex-1 border-2 border-edge bg-paper font-bold uppercase"
              onClick={() => setStep('pick')}
            >
              ← Pick
            </button>
            <button
              type="button"
              className="h-12 flex-1 border-2 border-edge bg-ink font-bold uppercase text-mark"
              onClick={() => setStep('identify')}
            >
              ID →
            </button>
          </div>
        </section>
      ) : null}

      {step === 'identify' ? (
        <section className="space-y-4 border-2 border-edge bg-wash p-4">
          <label className="block space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider">Who’s ordering</span>
            <div className="flex gap-2">
              <input
                className="h-11 flex-1 border-2 border-edge bg-paper px-3"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <button
                type="button"
                className="border-2 border-edge bg-paper px-3 text-xs font-bold uppercase"
                onClick={() => setLookup(email.trim())}
              >
                Find
              </button>
            </div>
          </label>
          {customer.data ? (
            <p className="text-sm font-semibold text-ok">
              {customer.data.name} · {customer.data.deliveryCountry}/{customer.data.orderCurrency}
            </p>
          ) : null}
          {customer.isError ? (
            <p className="text-sm font-semibold text-bad">
              {customer.error instanceof ApiError ? customer.error.message : 'Not found'}
            </p>
          ) : null}
          <label className="block space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider">Code</span>
            <input
              className="h-11 w-full border-2 border-edge bg-paper px-3"
              value={coupon}
              onChange={(e) => setCoupon(e.target.value)}
              placeholder="optional"
            />
          </label>
          {customer.data ? (
            <div className="flex flex-wrap gap-2">
              {customer.data.discountCoupons
                .filter((c) => !c.expired && !c.consumed)
                .map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="border-2 border-edge bg-mark px-2 py-1 text-[10px] font-bold uppercase"
                    onClick={() => setCoupon(c.code)}
                  >
                    {c.code}
                  </button>
                ))}
            </div>
          ) : null}
          {create.isError ? (
            <p className="text-sm font-semibold text-bad">
              {create.error instanceof ApiError ? create.error.message : 'Failed'}
            </p>
          ) : null}
          <div className="flex gap-2">
            <button
              type="button"
              className="h-12 flex-1 border-2 border-edge bg-paper font-bold uppercase"
              onClick={() => setStep('bag')}
            >
              ← Bag
            </button>
            <button
              type="button"
              disabled={create.isPending}
              className="h-12 flex-1 border-2 border-edge bg-ink font-bold uppercase text-mark disabled:opacity-50"
              onClick={() =>
                create.mutate({
                  email,
                  couponCode: coupon.trim() || undefined,
                  items: bag.lines.map((l) => ({
                    productId: l.product.id,
                    quantity: l.quantity,
                  })),
                })
              }
            >
              Stamp ticket
            </button>
          </div>
        </section>
      ) : null}
      </div>
    </>
  )
}

function TicketsPage() {
  const q = useQuery({ queryKey: ['orders'], queryFn: api.getOrders })
  return (
    <>
      <TopBar bagCount={0} />
      <div className="mx-auto max-w-xl px-4 py-6">
      <div className="flex items-end justify-between gap-3">
        <h1 className="font-display text-4xl uppercase">Tickets</h1>
        <Link to="/" className="text-sm font-bold uppercase underline">
          New run
        </Link>
      </div>
      {q.isLoading ? <p className="mt-4 text-fade">Loading…</p> : null}
      <div className="mt-6 columns-1 gap-3 sm:columns-2">
        {(q.data ?? []).map((o) => (
          <Link
            key={o.id}
            to={`/orders/${o.id}`}
            className="mb-3 block break-inside-avoid rotate-[-1deg] border-2 border-edge bg-mark px-3 py-3 shadow-[4px_4px_0_#111] hover:rotate-0"
          >
            <p className="text-[10px] font-bold uppercase tracking-wider">{o.id.slice(-8)}</p>
            <p className="mt-1 text-sm font-bold uppercase">
              {o.paymentStatus}
            </p>
            <p className="text-sm">
              {formatMoney(o.payableMinor, o.currency as 'GBP' | 'EUR')}
            </p>
          </Link>
        ))}
      </div>
      </div>
    </>
  )
}

function ReceiptPage() {
  const { id = '' } = useParams()
  const client = useQueryClient()
  const q = useQuery({
    queryKey: ['order', id],
    queryFn: () => api.getOrder(id),
    enabled: !!id,
    refetchInterval: (query) =>
      query.state.data?.status === 'awaiting_payment' ? 5000 : false,
  })
  const pay = useMutation({
    mutationFn: (outcome: 'success' | 'failure') => api.simulatePayment(id, outcome),
    onSuccess: () => client.invalidateQueries({ queryKey: ['order', id] }),
  })
  const refund = useMutation({
    mutationFn: () => api.refundOrder(id),
    onSuccess: () => client.invalidateQueries({ queryKey: ['order', id] }),
  })

  if (q.isLoading) {
    return (
      <div className="mx-auto max-w-md px-4 py-10">
        <p className="text-fade">Printing…</p>
      </div>
    )
  }
  if (!q.data) {
    return (
      <div className="mx-auto max-w-md px-4 py-10">
        <p className="text-bad">No receipt</p>
      </div>
    )
  }

  const order = q.data
  const attempts = order.paymentAttempts ?? []

  return (
    <>
      <TopBar bagCount={0} />
      <div className="mx-auto max-w-md px-4 py-8">
      <article className="border-2 border-dashed border-edge bg-paper px-5 py-6 font-mono text-sm">
        <p className="text-center text-[10px] font-bold uppercase tracking-[0.35em]">
          fieldkit receipt
        </p>
        <h1 className="mt-2 text-center font-sans text-2xl font-bold uppercase">
          {order.paymentStatus}
        </h1>
        <p className="mt-1 text-center text-[10px] text-fade">{order.id}</p>
        <hr className="my-4 border-edge border-dashed" />
        <p>
          {order.customerName}
          <br />
          <span className="text-fade">{order.customerEmail}</span>
        </p>
        <p className="mt-2 text-fade">
          exp {new Date(order.expiresAt).toLocaleString()}
        </p>
        <hr className="my-4 border-edge border-dashed" />
        {order.items.map((i) => (
          <div key={i.id} className="mb-2 flex justify-between gap-2">
            <span>
              {i.productName} x{i.quantity}
            </span>
            <span>{formatMoney(i.lineGrossMinor, order.currency as 'GBP' | 'EUR')}</span>
          </div>
        ))}
        <div className="mt-3 flex justify-between font-bold">
          <span>TOTAL</span>
          <span>{formatMoney(order.payableMinor, order.currency as 'GBP' | 'EUR')}</span>
        </div>
        <div className="mt-2 flex justify-between text-fade">
          <span>vat</span>
          <span>{formatMoney(order.taxTotalMinor, order.currency as 'GBP' | 'EUR')}</span>
        </div>
        <div className="mt-2 flex justify-between text-fade">
          <span>disc</span>
          <span>
            -{formatMoney(order.discountTotalMinor, order.currency as 'GBP' | 'EUR')}
          </span>
        </div>
        <hr className="my-4 border-edge border-dashed" />
        <p className="text-[10px] uppercase tracking-wider text-fade">attempts</p>
        {attempts.length === 0 ? (
          <p className="text-fade">—</p>
        ) : (
          attempts.map((a, idx) => (
            <p key={a.id}>
              {idx + 1}. {a.outcome}
            </p>
          ))
        )}
      </article>

      <div className="mt-4 flex flex-col gap-2">
        {order.availableActions.includes('simulate_payment_success') ? (
          <button
            className="h-11 border-2 border-edge bg-ok font-bold uppercase text-paper"
            onClick={() => pay.mutate('success')}
          >
            Clear payment
          </button>
        ) : null}
        {order.availableActions.includes('simulate_payment_failure') ? (
          <button
            className="h-11 border-2 border-edge bg-paper font-bold uppercase text-bad"
            onClick={() => pay.mutate('failure')}
          >
            Bounce payment
          </button>
        ) : null}
        {order.availableActions.includes('request_refund') ? (
          <button
            className="h-11 border-2 border-edge bg-ink font-bold uppercase text-mark"
            onClick={() => refund.mutate()}
          >
            Refund
          </button>
        ) : null}
        <Link to="/orders" className="text-center text-sm font-bold uppercase underline">
          All tickets
        </Link>
      </div>
      {pay.isSuccess && pay.variables === 'failure' ? (
        <p className="mt-3 text-center text-sm font-semibold text-bad">
          Bounce saved — still awaiting payment.
        </p>
      ) : null}
      </div>
    </>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<BuildFlow />} />
          <Route path="/orders" element={<TicketsPage />} />
          <Route path="/orders/:id" element={<ReceiptPage />} />
          <Route path="/cart" element={<Navigate to="/" replace />} />
          <Route path="/checkout" element={<Navigate to="/" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  )
}
