import { useRef, useState } from 'react'
import { formatAmount, parseAmount, perspective, preset, simulate } from '@covertogether/reference'
import { people, Portrait, SYNTHETIC_CAST } from '../components/GroupIllustration.js'
import { SplitIntro } from '../components/SplitIntro.js'
import {
  ArrowRightIcon,
  ArrowUpIcon,
  CheckCircleIcon,
  FoldMark,
  LockIcon,
  ReceiptIcon,
  RefreshIcon,
  ShieldIcon,
  UsersIcon,
} from '../components/Icons.js'
import '../styles/home.css'

const examples = [
  {
    name: 'Home care',
    amount: '1200',
    path: 'M12 21C9 18 2 13 2 7.5A5.5 5.5 0 0 1 12 5a5.5 5.5 0 0 1 10 2.5C22 13 15 18 12 21ZM8 11h8m-4-4v8',
  },
  { name: 'Rent', amount: '2400', path: 'M3 10 12 3l9 7v11h-6v-7H9v7H3Z' },
  {
    name: 'Group trip',
    amount: '840',
    path: 'M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M4 6h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2ZM7 6v14m10-14v14',
  },
  { name: 'Dinner', amount: '180', path: 'M3 3v6a4 4 0 0 0 8 0V3M7 3v18m13 0V3q-5 2-5 11h5' },
  {
    name: 'Group gift',
    amount: '360',
    path: 'M3 8h18v4H3ZM5 12v9h14v-9M12 8v13m0-13C2 8 5 0 9 3q2 1 3 5Zm0 0C22 8 19 0 15 3q-2 1-3 5Z',
  },
] as const

type Bill = { name: string; amount: string }
const dollar = parseAmount('1')
const cent = dollar / 100n

function money(value: bigint) {
  const [whole, fraction] = formatAmount(value).split('.')
  const grouped = whole?.replace(/\B(?=(\d{3})+(?!\d))/g, ',') ?? '0'
  return '$' + grouped + (fraction ? '.' + fraction.padEnd(2, '0') : '')
}

// Scale the playground's invented budgets to the visitor's sample bill.
// Keep whole cents in the limits and put the shortfall remainder in the last limit.
function exampleSplit(amount: string, short: boolean) {
  const price = parseAmount(amount)
  const sample = preset(short ? 'short' : 'unequal')
  const base = sample.plans[0].price
  const scale = (limit: bigint) => ((limit * price) / base / cent) * cent
  const [a, b, c, d] = sample.limits
  const alice = scale(a)
  const ben = scale(b)
  const claire = scale(c)
  const gap = price >= 4n * dollar ? dollar : cent
  const daniel = short ? price - gap - alice - ben - claire : scale(d)
  const result = simulate({
    ...sample,
    limits: [alice, ben, claire, daniel],
    plans: [{ ...sample.plans[0], price }],
  })
  return { price, gap, result, remaining: price - alice - ben }
}

function Opening({ onPreview }: { onPreview: (bill: Bill) => void }) {
  const [value, setValue] = useState('')
  const [error, setError] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  function preview(bill: Bill) {
    setError(false)
    setValue(money(parseAmount(bill.amount)))
    onPreview(bill)
  }
  function submit() {
    const raw = value.trim().replace(/^\$\s*/, '')
    if (!value.trim()) {
      preview(examples[0])
    } else if (/^(?:[1-9]\d{0,4}|[1-9]\d?,\d{3})(?:\.\d{1,2})?$/.test(raw)) {
      preview({ name: 'Shared bill', amount: raw.replace(',', '') })
    } else {
      setError(true)
      input.current?.focus()
    }
  }
  return (
    <section className="opening" aria-labelledby="home-title" id="top">
      <SplitIntro />
      <div className="opening-content">
        <h1 id="home-title">
          <span>Share the bill.</span> <span>Keep budgets private.</span>
        </h1>
        <p>
          Everyone sets a private limit. CoverTogether splits the bill as evenly as those limits
          allow and returns the rest.
        </p>
        <form
          className="bill-form"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <div className="bill-field">
            <input
              ref={input}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              aria-label="Example bill amount in dollars"
              placeholder="Bill amount (e.g. $1,200)"
              value={value}
              onChange={(event) => {
                setValue(event.target.value)
                setError(false)
              }}
              aria-invalid={error}
              aria-describedby={error ? 'bill-error' : undefined}
            />
            <button aria-label="Preview the split" type="submit">
              <ArrowUpIcon size={28} />
            </button>
          </div>
          {error && (
            <div id="bill-error" role="alert">
              Enter $1 to $99,999.99 with up to two decimal places.
            </div>
          )}
          <div className="bill-choices">
            {examples.map((example) => (
              <button
                type="button"
                key={example.name}
                onClick={() => {
                  preview(example)
                }}
              >
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.65"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d={example.path} />
                </svg>
                {example.name}
              </button>
            ))}
          </div>
        </form>
      </div>
      <div className="opening-example">
        <a href="/playground">
          Try an example <ArrowRightIcon size={18} />
        </a>
        <span>No wallet needed · Testnet only</span>
      </div>
    </section>
  )
}

type Split = ReturnType<typeof exampleSplit>
function Phone({ bill, split }: { bill: Bill; split: Split }) {
  const { price, result } = split
  const paid = result.status === 'paid'
  return (
    <section className="split-phone" aria-label="Example split" aria-live="polite">
      <div className="phone-heading">
        <FoldMark size={22} /> {bill.name}
      </div>
      <div className="phone-price">{money(price)}</div>
      <div className="phone-status">
        {paid ? (
          <>
            <CheckCircleIcon size={17} /> Paid in full
          </>
        ) : (
          <>
            <RefreshIcon size={17} /> All deposits returned
          </>
        )}
      </div>
      <table>
        <thead>
          <tr>
            <th scope="col">Person</th>
            <th scope="col">Limit</th>
            <th scope="col">Paid</th>
          </tr>
        </thead>
        <tbody key={result.status}>
          {people.map((i) => (
            <tr key={i} className={`person-${String(i)}`}>
              <th scope="row">
                <span>
                  <Portrait index={i} />
                  {SYNTHETIC_CAST[i].name}
                </span>
              </th>
              <td>{money(result.members[i]?.deposit ?? 0n)}</td>
              <td>{money(result.members[i]?.charge ?? 0n)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="phone-total">
        Recipient gets <strong>{money(result.paid)}</strong>
      </div>
      <small>Example with invented limits</small>
    </section>
  )
}

function ReceiptPreview({ split }: { split: Split }) {
  const [privateView, setPrivateView] = useState(false)
  const { result, price } = split
  const view = perspective(result, privateView ? 2 : 'organizer')
  const receipt = 'receipt' in view ? view.receipt : undefined
  const lines = receipt
    ? [
        ['Claire deposited', money(receipt.deposit)],
        ['Claire paid', money(receipt.charge)],
        ['Returned to Claire', money(receipt.returned)],
        ['Other limits', 'Hidden'],
      ]
    : [
        ['Bill total', money(price)],
        ['Recipient received', money(view.paid)],
        ['Individual limits', 'Hidden'],
        ['Individual shares', 'Hidden'],
      ]
  return (
    <section className="privacy-panel" id="privacy">
      <div className="landing-pair">
        <div>
          <h2>
            One shared result.
            <br />
            Four private receipts.
          </h2>
          <p>
            Everyone can check whether the bill was paid. Only you can open your receipt to see what
            you paid and what came back.
          </p>
          <div className="receipt-switch" role="group" aria-label="Example receipt view">
            <button
              type="button"
              aria-pressed={!privateView}
              onClick={() => {
                setPrivateView(false)
              }}
            >
              Group outcome
            </button>
            <button
              type="button"
              aria-pressed={privateView}
              onClick={() => {
                setPrivateView(true)
              }}
            >
              Claire&apos;s receipt
            </button>
          </div>
        </div>
        <div className="ct-evergreen-card" aria-live="polite">
          <div>
            {privateView ? <Portrait index={2} /> : <UsersIcon size={28} />}{' '}
            {privateView ? 'Claire’s receipt' : 'Group outcome'}
          </div>
          <dl key={String(privateView)}>
            {lines.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <small>
            {privateView ? <LockIcon size={15} /> : <UsersIcon size={15} />} Example ·{' '}
            {privateView ? 'Owner only' : 'Public result'}
          </small>
        </div>
      </div>
    </section>
  )
}

const questions = [
  [
    'Do I need a wallet?',
    'You can try every example and inspect recorded payments without a wallet. To fund a payment or open a testnet receipt, connect the invited wallet on BNB Smart Chain testnet.',
  ],
  [
    'Can I use real money?',
    'CoverTogether runs on BNB Smart Chain testnet. It uses cUSDCMock test tokens for contributions and test BNB for transaction fees. Neither is real money.',
  ],
  [
    'What can the organizer see?',
    'The organizer can see the bill, recipient, invited wallets and payment status. Limits, individual charges and refunds stay encrypted. Wallet addresses, transaction timing and gas use are public.',
  ],
  [
    'What if the group falls short?',
    'The recipient gets nothing. Each contributor can reclaim their deposit once the round ends unsuccessfully. Someone must submit the return transactions. Network fees still apply.',
  ],
  [
    'Can the same group split another bill?',
    'Yes. Save the four wallets as a group. Each new bill needs fresh approval and funding, so nobody is charged automatically.',
  ],
] as const

function LearnMore() {
  return (
    <>
      <section className="setup landing-pair">
        <div>
          <h2>
            From one invitation
            <br />
            to one payment.
          </h2>
          <p>Agree on the bill together. Leave the money conversation out of the group chat.</p>
          <a className="landing-button" href="/create">
            Create a payment
          </a>
        </div>
        <ol>
          <li>
            <ReceiptIcon size={34} />
            <h3>Set the terms</h3>
            <p>
              Choose a recipient, a total and a deadline. Invite four wallets to review the same
              bill.
            </p>
          </li>
          <li>
            <LockIcon size={34} />
            <h3>Set a private limit</h3>
            <p>
              Each person deposits their limit. The contract calculates shares using encrypted
              amounts.
            </p>
          </li>
          <li>
            <CheckCircleIcon size={34} />
            <h3>Settle the bill</h3>
            <p>
              Once the whole bill is covered, the recipient gets one payment. Each person can claim
              any unused funds.
            </p>
          </li>
        </ol>
      </section>
      <section className="records">
        <div className="landing-pair">
          <div>
            <h2>See the test results.</h2>
            <p>
              Follow four wallets through recorded payments on BNB testnet, one transaction at a
              time.
            </p>
            <a className="landing-link" href="/evidence">
              Browse all evidence <ArrowRightIcon />
            </a>
          </div>
          <div className="record-links">
            <a href="/replay/paid">
              <CheckCircleIcon />
              <span>
                Paid in full<small>The recipient received $1,200.</small>
              </span>
              <ArrowRightIcon />
            </a>
            <a href="/replay/short">
              <RefreshIcon />
              <span>
                One dollar short<small>All $1,199 went back to the group.</small>
              </span>
              <ArrowRightIcon />
            </a>
            <a href="/evidence/access">
              <ShieldIcon />
              <span>
                Private receipt access<small>Only the owner could open the receipt.</small>
              </span>
              <ArrowRightIcon />
            </a>
          </div>
        </div>
      </section>
      <section className="faq landing-pair" id="faq">
        <h2>
          Frequently asked
          <br />
          questions
        </h2>
        <div>
          {questions.map(([question, answer]) => (
            <details key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
          <a className="landing-link" href="/privacy">
            Read the privacy guide <ArrowRightIcon />
          </a>
        </div>
      </section>
      <section className="closing">
        <div>
          {people.map((index) => (
            <Portrait key={index} index={index} />
          ))}
        </div>
        <h2>Ready to split a bill?</h2>
        <p>Try the simulator or create a payment with test tokens.</p>
        <div>
          <a className="landing-button" href="/playground">
            Open simulator
          </a>
          <a className="landing-button" href="/create">
            Get started
          </a>
        </div>
      </section>
    </>
  )
}

export function Home() {
  const [bill, setBill] = useState<Bill>(examples[0])
  const [short, setShort] = useState(false)
  const demo = useRef<HTMLElement>(null)
  const split = exampleSplit(bill.amount, short)
  const gapLabel = split.gap === dollar ? 'One dollar short' : 'One cent short'
  return (
    <>
      <Opening
        onPreview={(next) => {
          setBill(next)
          setShort(false)
          demo.current?.focus({ preventScroll: true })
          demo.current?.scrollIntoView({
            block: demo.current.offsetHeight > window.innerHeight ? 'start' : 'center',
            behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
              ? 'instant'
              : 'smooth',
          })
        }}
      />
      <section className="premise" id="how-it-works">
        <h2>
          One bill. Four budgets.
          <br />
          <span>How do you split it?</span>
        </h2>
      </section>
      <section
        className="demo landing-pair"
        ref={demo}
        tabIndex={-1}
        aria-label="How Smart Split works"
      >
        <div>
          <h2>Start with equal shares.</h2>
          <p>
            When someone reaches their limit, Smart Split divides the rest equally among those who
            can still contribute.
          </p>
          <div className="demo-options" role="group" aria-label="Compare outcomes">
            <button
              type="button"
              aria-pressed={!short}
              onClick={() => {
                setShort(false)
              }}
            >
              <CheckCircleIcon />
              Enough to cover the bill
            </button>
            <button
              type="button"
              aria-pressed={short}
              onClick={() => {
                setShort(true)
              }}
            >
              <RefreshIcon />
              {gapLabel}
            </button>
          </div>
          <p aria-live="polite">
            {short
              ? 'The group falls short. The recipient gets nothing and all four deposits go back in full.'
              : `Alice and Ben reach their limits. Claire and Daniel share the remaining ${money(split.remaining)}.`}
          </p>
          <a href="#top" className="landing-link">
            Change the bill <ArrowUpIcon />
          </a>
        </div>
        <Phone bill={bill} split={split} />
      </section>
      <ReceiptPreview split={split} />
      <LearnMore />
    </>
  )
}
