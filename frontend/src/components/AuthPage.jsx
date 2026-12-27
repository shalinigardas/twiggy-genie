import { useState } from 'react'

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune']
const ALLERGEN_OPTIONS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish']
const DIET_OPTIONS = [
  { value: 'veg', label: 'Vegetarian', desc: 'Pure veg dishes' },
  { value: 'jain', label: 'Jain', desc: 'Strict Jain-friendly' },
  { value: 'eggetarian', label: 'Eggetarian', desc: 'Veg + egg dishes' },
  { value: 'nonveg', label: 'Non-Veg', desc: 'Everything allowed' },
]

export default function AuthPage({ mode, onSwitchMode, onSubmit, onCancel, loading, error }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [city, setCity] = useState('Bengaluru')
  const [address, setAddress] = useState('')
  const [diet, setDiet] = useState('veg')
  const [allergens, setAllergens] = useState([])
  const [budget, setBudget] = useState('500')
  const [localError, setLocalError] = useState('')

  function toggleAllergen(tag) {
    setAllergens((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    )
  }

  function handleSubmit(e) {
    e.preventDefault()
    setLocalError('')

    if (mode === 'signup') {
      if (!name.trim()) {
        setLocalError('Please enter your full name.')
        return
      }
      if (password.length < 8) {
        setLocalError('Password must be at least 8 characters long.')
        return
      }
      if (password !== confirmPassword) {
        setLocalError('Password and confirm password do not match.')
        return
      }
      const numBudget = Number(budget)
      if (!Number.isInteger(numBudget) || numBudget <= 0 || numBudget > 100000) {
        setLocalError('Budget must be a whole number between ₹1 and ₹100,000.')
        return
      }
      onSubmit({
        mode: 'signup',
        payload: {
          name: name.trim(),
          email: email.trim().toLowerCase(),
          password,
          city,
          address: address.trim() || null,
          diet,
          allergens,
          budget: numBudget,
        },
      })
    } else {
      onSubmit({
        mode: 'login',
        payload: {
          email: email.trim().toLowerCase(),
          password,
        },
      })
    }
  }

  const shownError = localError || error

  return (
    <section className="tg-auth-page">
      <div className="tg-auth-card">
        <div className="tg-auth-header">
          <button type="button" className="tg-back-link" onClick={onCancel}>
            ← Back to home
          </button>
          <span className="tg-auth-eyebrow">TWIGGY GENIE ACCOUNT</span>
          <h1>{mode === 'signup' ? 'Create your account' : 'Welcome back'}</h1>
          <p>
            {mode === 'signup'
              ? 'Save your diet, allergens, address, and budget so Genie protects every order.'
              : 'Sign in to access your saved safety profile, cart, orders, and Genie chat.'}
          </p>
        </div>

        <div className="tg-auth-tabs">
          <button
            type="button"
            className={mode === 'login' ? 'active' : ''}
            onClick={() => {
              setLocalError('')
              onSwitchMode('login')
            }}
          >
            Log in
          </button>
          <button
            type="button"
            className={mode === 'signup' ? 'active' : ''}
            onClick={() => {
              setLocalError('')
              onSwitchMode('signup')
            }}
          >
            Create account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="tg-form">
          {mode === 'signup' && (
            <div className="tg-field">
              <label>Full name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Aarav Sharma"
                autoComplete="name"
              />
            </div>
          )}

          <div className="tg-field">
            <label>Email address *</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
            />
          </div>

          <div className="tg-field-row">
            <div className="tg-field">
              <label>Password *</label>
              <input
                type="password"
                required
                minLength={mode === 'signup' ? 8 : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'signup' ? 'Min 8 characters' : 'Your password'}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              />
            </div>

            {mode === 'signup' && (
              <div className="tg-field">
                <label>Confirm password *</label>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  autoComplete="new-password"
                />
              </div>
            )}
          </div>

          {mode === 'signup' && (
            <>
              <div className="tg-field-row">
                <div className="tg-field">
                  <label>City *</label>
                  <select value={city} onChange={(e) => setCity(e.target.value)}>
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="tg-field">
                  <label>Default budget (₹) *</label>
                  <input
                    type="number"
                    required
                    min="1"
                    max="100000"
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                  />
                </div>
              </div>

              <div className="tg-field">
                <label>Delivery address</label>
                <textarea
                  rows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Flat / house no., street, area, landmark"
                />
              </div>

              <div className="tg-field">
                <label>Dietary preference *</label>
                <div className="tg-diet-grid">
                  {DIET_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`tg-diet-option ${diet === opt.value ? 'active' : ''}`}
                      onClick={() => setDiet(opt.value)}
                    >
                      <strong>{opt.label}</strong>
                      <span>{opt.desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="tg-field">
                <label>Allergens to strictly exclude</label>
                <div className="tg-chip-row">
                  {ALLERGEN_OPTIONS.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className={`tg-chip danger ${allergens.includes(tag) ? 'active' : ''}`}
                      onClick={() => toggleAllergen(tag)}
                    >
                      {allergens.includes(tag) ? '✕ ' : ''}
                      {tag.replace('_', ' ')}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {shownError && <div className="tg-alert error">{shownError}</div>}

          <button type="submit" className="tg-btn tg-btn-primary tg-btn-lg" disabled={loading}>
            {loading
              ? 'Please wait...'
              : mode === 'signup'
                ? 'Create account →'
                : 'Log in →'}
          </button>
        </form>
      </div>
    </section>
  )
}
