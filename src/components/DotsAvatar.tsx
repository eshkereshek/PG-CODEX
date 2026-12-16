import { memo, useId } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import type { AgentStatus, Avatar } from '../config/agents'

export const palette = {
  orange: ['#ffda80', '#ff9c27', '#ff7314', '#ce3b03', '#ffab60'],
  yellow: ['#fff8a0', '#ffdd34', '#ffbc09', '#e07600', '#f7d15e'],
  violet: ['#ffbfed', '#fb87d8', '#d757e0', '#8730c3', '#f6a1e8'],
  blue: ['#c5f8ff', '#6cd9ff', '#4395ff', '#3154cb', '#80c6ff'],
  mint: ['#ceffcf', '#74edbd', '#2bc7ab', '#188d85', '#76e5c4'],
  coral: ['#ffd4a7', '#ff9079', '#fb5f66', '#bb355f', '#ff9a91'],
  peach: ['#fff0a5', '#ffb762', '#ff7482', '#b33485', '#ffc087'],
  lilac: ['#f3dbff', '#c4a4ff', '#8e75f8', '#5239bd', '#c6acff'],
  lime: ['#fcffa4', '#d2f357', '#91d33e', '#388630', '#cbf276'],
  lagoon: ['#c5ffed', '#52eedb', '#229bd8', '#2846b7', '#77ebe0'],
  berry: ['#ffccde', '#fe7fa7', '#ef3064', '#a90d52', '#ff96af'],
  pearl: ['#ffffff', '#ece7d9', '#c1c3cc', '#797d93', '#e3dfd8'],
}

// Quadratic joins keep the scallops and the five tips smoothly rounded at every scale.
function lobes(n: number, inner: number, outer: number) {
  const points = Array.from({ length: n * 2 }, (_, i) => {
    const angle = i * Math.PI / n
    const radius = i % 2 ? inner : outer
    return [60 + radius * Math.sin(angle), 60 - radius * Math.cos(angle)]
  })
  const midpoints = points.map(([x, y], i) => {
    const next = points[(i + 1) % points.length]
    return `${(x + next[0]) / 2} ${(y + next[1]) / 2}`
  })
  return `M${midpoints.at(-1)} ` + points.map(([x, y], i) => `Q${x} ${y} ${midpoints[i]}`).join(' ') + 'Z'
}

const bodies = {
  cloud: 'M29 99C1 99 -5 61 14 49C12 33 25 21 41 23C51 3 82 7 88 27C103 25 113 37 110 52C129 71 111 101 91 98C82 110 70 109 59 104C47 112 34 108 29 99Z',
  wave: lobes(10, 43, 61),
  triangle: 'M40 23C51 4 70 4 81 24L111 77C120 96 107 108 89 108H31C11 108 0 94 10 76Z',
  heart: 'M60 111C48 111 5 75 5 42C5 12 38 3 55 21C58 24 61 26 65 21C83 3 115 12 115 42C115 74 73 111 60 111Z',
  drop: 'M57 9C64 2 72 8 77 17C92 42 108 50 108 72A48 43 0 0 1 12 72C12 48 36 34 57 9Z',
  star: lobes(5, 35, 69),
}

interface Props {
  avatar: Avatar
  size?: number
  status?: AgentStatus
  live?: boolean
  className?: string
  bare?: boolean
}

export const DotsAvatar = memo(function DotsAvatar({ avatar, size = 48, status, live, className = '', bare }: Props) {
  const id = 'dot' + useId().replace(/:/g, '')
  const ref = (name: string) => `url(#${id}${name})`
  const { shape, color, eyes, bow, beret, headwear, expression = 'friendly', photo } = avatar
  const [light, mid, deep, dark] = palette[color]
  const speak = status === 'speaking'
  const thinking = status === 'thinking'
  const resting = useReducedMotion() || !(live || speak || thinking)
  const dy = shape === 'triangle' || shape === 'drop' ? 8 : shape === 'heart' ? -3 : 1
  const big = size > 70
  return (
    <motion.span
      aria-hidden="true"
      className={`avatar ${className}`}
      style={{ width: size, height: size }}
      animate={resting ? { y: 0, rotate: 0, scale: 1 } : {
        y: [0, -size * (speak ? .06 : .029), 0],
        rotate: thinking ? [-6, 6, -6] : [-1.6, 2, -1.6],
        scale: [1, speak ? 1.055 : 1.02, 1],
      }}
      transition={resting ? { duration: .25 } : { duration: speak ? .62 : thinking ? 1.35 : 3.8, repeat: Infinity, ease: 'easeInOut' }}
    >
      {photo && !bare ? <img alt="" className="avatar-photo" draggable="false" src={photo}/> :
      <svg viewBox="0 0 120 120" width="100%" height="100%" overflow="visible">
        <defs>
          <radialGradient id={id+'body'} cx=".34" cy=".21" r=".82">
            <stop stopColor={light}/><stop offset=".4" stopColor={mid}/>
            <stop offset=".78" stopColor={deep}/><stop offset="1" stopColor={dark}/>
          </radialGradient>
          <linearGradient id={id+'glass'} x2=".28" y2="1">
            <stop stopColor="#565550"/><stop offset=".36" stopColor="#222123"/><stop offset="1" stopColor="#0c0b10"/>
          </linearGradient>
          <linearGradient id={id+'ring'} x2=".3" y2="1">
            <stop stopColor="#453b31"/><stop offset=".45" stopColor="#181619"/><stop offset="1" stopColor="#2c1a17"/>
          </linearGradient>
          <linearGradient id={id+'gold'} x2=".55" y2="1">
            <stop stopColor="#fff9ba"/><stop offset=".48" stopColor="#ffc640"/>
            <stop offset=".74" stopColor="#f39921"/><stop offset="1" stopColor="#ffe17a"/>
          </linearGradient>
          <linearGradient id={id+'lens'} x2=".65" y2="1">
            <stop stopColor="white" stopOpacity=".62"/><stop offset=".7" stopColor="white" stopOpacity=".08"/>
            <stop offset="1" stopColor="#ffffed" stopOpacity=".35"/>
          </linearGradient>
          <filter id={id+'soft'} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3.6"/>
          </filter>
          <clipPath id={id+'clip'}><path d={bodies[shape]}/></clipPath>
        </defs>
        <g transform={(beret || headwear) && !bare ? 'translate(4 8) scale(.93)' : undefined}>
          <path d={bodies[shape]} fill={ref('body')} />
          <g clipPath={ref('clip')}>
            <g filter={ref('soft')} fill="none">
              <path d={bodies[shape]} stroke={dark} strokeWidth="9" opacity=".65" transform="translate(-2 -4)"/>
              <path d={bodies[shape]} stroke="#fffadf" strokeWidth="7" opacity=".72" transform="translate(2 5)"/>
              <path d={bodies[shape]} stroke={mid} strokeWidth="4" transform="translate(1 1)"/>
            </g>
            <path d={bodies[shape]} stroke="white" strokeOpacity=".2" strokeWidth="2" fill="none"/>
            {big && <ellipse cx="42" cy="21" rx="14" ry="5" transform="rotate(-32 42 21)" fill="white" opacity=".24" filter={ref('soft')}/>}
          </g>
          {!bare && <>
            <g transform={`translate(0 ${dy})`}>
              <g filter={ref('soft')} opacity=".32" fill="#ed4752">
                <ellipse cx="31" cy="73" rx="10" ry="5"/><ellipse cx="89" cy="73" rx="10" ry="5"/>
              </g>
              {eyes === 'shades' ? <g>
                <path d="M12 47Q60 44 108 47L104 57H15Z" fill="#19151a"/>
                {[0, 1].map(i => <g key={i} transform={i ? 'translate(120 0) scale(-1 1)' : ''}>
                  <path d="M16 49Q32 46 55 50C55 63 51 75 36 75Q16 75 16 49" stroke="#151315" strokeWidth="4.6" fill={ref('glass')}/>
                  <path d="M23 52L35 51L25 65Q22 61 23 52M39 52H43L30 70L27 68Z" fill="white" opacity=".16"/>
                  <path d="M20 50Q36 48 52 51" stroke="white" strokeOpacity=".32" strokeWidth="1.8" fill="none"/>
                </g>)}
              </g> : <>
                {[40,80].map(x => {
                  const rim = eyes === 'round' || (eyes === 'monocle' && x === 80)
                  return <g key={x}>
                    {rim && <g>
                      <circle cx={x} cy="60" r="17" stroke={dark} strokeWidth="5" fill="none" opacity=".25"/>
                      <circle cx={x} cy="57" r="17" stroke={ref('ring')} strokeWidth="5" fill={ref('lens')}/>
                      <path d={`M${x-11} 53q2-6 9-7`} stroke="white" strokeWidth="2.8" strokeLinecap="round" fill="none" opacity=".7"/>
                    </g>}
                    {expression === 'happy' || (expression === 'wink' && x === 80) ?
                      <path d={`M${x-7} 62q7 -13 14 0`} stroke={ref('glass')} strokeWidth="5.6" strokeLinecap="round" fill="none"/> :
                      <g transform={expression === 'focused' ? `rotate(${x === 40 ? -15 : 15} ${x} 59)` : undefined}>
                        <ellipse cx={x} cy="58.5" rx={rim ? 4.7 : 6} ry={expression === 'focused' ? 5 : rim ? 7.7 : 9.5} fill={ref('glass')}/>
                        <circle cx={x-1.6} cy={expression === 'focused' ? 57 : 55} r="1.85" fill="white"/>
                      </g>}
                    {expression === 'focused' && <path d={`M${x-7} ${x === 40 ? 46 : 51}l14 ${x === 40 ? 5 : -5}`}
                      stroke="#262022" strokeWidth="3.6" strokeLinecap="round"/>}
                  </g>
                })}
                {eyes === 'round' && <path d="M57 56Q60 54 63 56M18 54L23 55M97 55L102 54" stroke="#201b19" fill="none" strokeLinecap="round" strokeWidth="5"/>}
                {eyes === 'monocle' && <g fill="none" stroke="#48301a" strokeLinecap="round">
                  <path d="M94 67Q105 80 96 96Q90 106 86 99" strokeWidth="3" strokeDasharray="1 3"/>
                  <path d="M32 40Q38 36 44 39" strokeWidth="3.4"/>
                </g>}
              </>}
              {speak ? <ellipse cx="60" cy="79" rx="5.5" ry="6" fill="#451b1a"/> :
                expression === 'happy' ? <g transform={eyes === 'shades' ? 'translate(0 3)' : undefined}>
                  <path d="M50 72Q60 75 70 72Q68 86 60 86T50 72" fill="#462024"/>
                  <path d="M55 82Q60 78 65 82Q60 88 55 82" fill="#fa8493"/>
                </g> :
                <path d={expression === 'focused' ? 'M55 79h10' : expression === 'wink' ? 'M52 79Q64 86 69 75' :
                  eyes === 'shades' ? 'M52 81Q61 87 69 79' : 'M53 76Q60 84 67 76'} stroke="#40211e" strokeWidth="3.8" strokeLinecap="round" fill="none"/>}
            </g>
            {bow && <g transform={`translate(60 ${95+dy})`}>
              <path d="M0 0C-22 -15 -25 -15 -24 0S-22 14 0 4C23 15 24 15 24 0S20 -12 0 0Z" fill={ref('glass')} stroke="#171617" strokeWidth="2"/>
              <rect x="-5.5" y="-6" width="11" height="14" rx="4" stroke="#141314" strokeWidth="2" fill={ref('glass')}/>
            </g>}
            {beret && <g transform="rotate(-15 45 12)">
              <path d="M17 25L71 22L68 30Q44 26 17 33Z" fill="#121216"/>
              <path d="M42 4L43 -3" stroke="#25232a" strokeWidth="5" strokeLinecap="round"/>
              <path d="M6 17Q9 0 42 1T80 18Q82 27 52 26L14 29Q3 29 6 17" fill={ref('glass')}/>
            </g>}
            {headwear === 'headphones' && <g>
              <path d="M8 61C1 -10 119 -11 112 61" stroke={ref('glass')} strokeWidth="8" fill="none"/>
              <path d="M12 33C30 -7 90 -7 108 33" stroke="#fff" opacity=".27" strokeWidth="2" fill="none"/>
              {[0, 1].map(n => <g key={n} transform={n ? 'translate(120 0) scale(-1 1)' : ''}>
                <rect x="3" y="46" width="17" height="37" rx="8" fill={ref('glass')} stroke="#171617" strokeWidth="2"/>
                <rect x="-1" y="51" width="11" height="27" rx="5" fill={ref('ring')}/>
                <path d="M8 54v19" stroke={ref('gold')} strokeWidth="2.8" strokeLinecap="round"/>
              </g>)}
            </g>}
            {headwear === 'cap' && <g transform="rotate(-13 55 24)">
              <path d="M18 29Q20 -1 55 -1T94 30Z" fill={ref('glass')}/>
              <path d="M35 26Q35 7 55 0M75 26Q75 7 55 0" fill="none" stroke="#ffffff33" strokeWidth="1.8"/>
              <path d="M17 29Q67 17 95 27Q115 37 96 39Q79 39 54 32Z" fill={ref('ring')} stroke="#1b191e" strokeWidth="2"/>
              <path d="M54 10l4 4-4 4-4-4Z" fill={ref('gold')}/>
            </g>}
            {headwear === 'crown' && <g transform="rotate(-12 60 14)">
              <path d="M35 30L26 4L46 15L59 -5L73 15L93 4L84 30Q59 23 35 30Z" fill={ref('gold')} stroke="#ffe294" strokeWidth="1.8" strokeLinejoin="round"/>
              <path d="M37 30Q60 25 82 30" stroke={ref('gold')} strokeWidth="7" strokeLinecap="round" fill="none"/>
              <path d="M59 8L64 15L59 22L54 15Z" fill="#ff517f" stroke="#ffe8b4" strokeWidth="1.8"/>
            </g>}
            {headwear === 'spark' && <g fill={ref('gold')} stroke="#fff6bb" strokeWidth="2" strokeLinejoin="round">
              <path d="M94 -4Q97 14 113 17Q97 21 94 38Q90 21 74 17Q90 14 94 -4Z"/>
              <path d="M112 29Q114 37 121 38Q114 40 112 47Q110 40 103 38Q110 37 112 29Z"/>
            </g>}
          </>}
        </g>
      </svg>}
    </motion.span>
  )
})
