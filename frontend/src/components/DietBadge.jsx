export default function DietBadge({ vegType = 'veg', jainFriendly = false, showLabel = false }) {
  const normalized = vegType === 'nonveg' ? 'nonveg' : vegType === 'egg' ? 'egg' : 'veg'
  const label = normalized === 'veg' ? 'Veg' : normalized === 'egg' ? 'Egg' : 'Non-veg'

  return (
    <span className="diet-badge-wrap">
      <span className={`fssai-badge ${normalized}`} title={label} aria-label={label}>
        <span className="fssai-dot" />
      </span>
      {showLabel && <span className={`diet-text ${normalized}`}>{label}</span>}
      {jainFriendly && <span className="jain-pill">Jain</span>}
    </span>
  )
}
