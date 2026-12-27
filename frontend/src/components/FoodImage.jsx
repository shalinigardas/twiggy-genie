import { useEffect, useState } from 'react'
import { getFallbackSvg } from '../data/foodImages'

export default function FoodImage({ src, alt, fallbackLabel, cuisine = '', className = '' }) {
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [src])

  const effectiveSrc = failed || !src ? getFallbackSvg(fallbackLabel || alt, cuisine) : src

  return (
    <img
      src={effectiveSrc}
      alt={alt}
      loading="lazy"
      className={className}
      onError={() => {
        if (!failed) setFailed(true)
      }}
    />
  )
}
