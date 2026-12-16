import { memo, useId } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import type { AgentStatus, Avatar } from '../config/agents'

export const palette = {
  orange: ['#ffda80', '#ff9c27', '#ff7314', '#ce3b03', '#ffab60'],
  yellow: ['#ffda5b', '#ffcb3e', '#ffb52e', '#de7310', '#f7d15e'],
  violet: ['#ef86ed', '#dd57df', '#c239c7', '#8730c3', '#f6a1e8'],
  blue: ['#669cff', '#4087f9', '#1d5aca', '#153687', '#80c6ff'],
  sky: ['#8decff', '#3ecfff', '#08a5f2', '#126ddf', '#74d5ff'],
  mint: ['#ceffcf', '#74edbd', '#2bc7ab', '#188d85', '#76e5c4'],
  coral: ['#ffa26f', '#fb7653', '#ed552c', '#ba3920', '#ff9a91'],
  peach: ['#fff0a5', '#ffb762', '#ff7482', '#b33485', '#ffc087'],
  lilac: ['#f3dbff', '#c4a4ff', '#8e75f8', '#5239bd', '#c6acff'],
  lime: ['#fcffa4', '#d2f357', '#91d33e', '#388630', '#cbf276'],
  lagoon: ['#c5ffed', '#52eedb', '#229bd8', '#2846b7', '#77ebe0'],
  berry: ['#ffb8d7', '#ff86ae', '#f25f98', '#c7285b', '#ff96af'],
  pearl: ['#ffffff', '#f1f3ff', '#d2d7ee', '#929cbb', '#e3e5f8'],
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
  cloud: 'M12 52C6 27 26 15 42 21C53 -3 96 5 95 35C120 32 126 86 99 91C87 112 32 114 19 96C-3 93 0 62 12 52Z',
  leaf: 'M101 8C79 25 21 5 10 60C-4 129 104 131 109 62C110 30 117 -3 101 8Z',
  planet: 'M15 49C31 -4 96 -3 105 53L119 55Q127 64 102 73C87 126 24 118 16 77L4 73Q-7 66 15 49Z',
  shell: 'M9 74Q-2 42 19 41Q14 15 40 22C49 1 74 2 82 22Q105 18 105 45Q123 47 109 76L88 103Q59 114 33 103Z',
  ghost: 'M12 65C9 -10 107 -11 108 60L113 99Q114 119 92 105Q81 96 72 106Q61 119 47 106Q36 96 23 107Q3 118 8 96Z',
  gem: 'M36 11H84Q90 11 94 18L114 50Q118 58 112 67L71 108Q60 119 49 108L8 67Q2 58 6 50L26 18Q30 11 36 11Z',
  circle: 'M60 6a54 54 0 1 1 0 108a54 54 0 1 1 0-108Z',
  capsule: 'M44 22H76a38 38 0 0 1 0 76H44a38 38 0 0 1 0-76Z',
  frog: 'M19 39C11 9 40 4 51 24Q60 22 69 24C80 4 109 9 101 39C132 72 105 111 60 111S-12 72 19 39Z',
  bunny: 'M30 33C18 1 46 -7 55 27L65 27C74 -7 102 1 90 33C133 64 105 113 60 113S-13 64 30 33Z',
  butterfly: 'M60 28C25 -2 -1 36 18 62C-4 90 27 114 54 101Q60 98 66 101C93 114 124 90 102 62C121 36 95 -2 60 28Z',
  wave: lobes(8, 41, 63),
  pom: 'M48 38Q60 26 72 38L106 64Q116 76 103 85L72 110Q60 120 48 110L17 85Q4 76 14 64Z M60 2a16 16 0 1 0 0 32a16 16 0 1 0 0-32Z',
  polygon: 'M53 9Q67 3 77 13L104 37Q116 46 112 61L103 91Q100 102 86 105L52 114Q42 117 32 107L12 87Q3 78 7 63L14 34Q18 19 30 16Z',
  diamond: 'M45 13Q60 -1 75 13L107 45Q121 60 107 75L75 107Q60 121 45 107L13 75Q-1 60 13 45Z',
  triangle: 'M27 27Q34 10 60 10Q84 10 91 28L113 83Q121 104 98 105Q55 115 18 104Q0 98 9 77Z',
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
  silhouette?: string
}

export const DotsAvatar = memo(function DotsAvatar({ avatar, size = 48, status, live, className = '', silhouette }: Props) {
  const id = 'dot' + useId().replace(/:/g, '')
  const ref = (name: string) => `url(#${id}${name})`
  const { shape, color, eyes, bow, beret, headwear, expression = 'friendly', photo, texture = 'matte' } = avatar
  const [light, mid, deep, dark] = palette[color]
  const speak = status === 'speaking'
  const thinking = status === 'thinking'
  const resting = useReducedMotion() || !(live || speak || thinking)
  const dy = shape === 'pom' ? 13 : ['triangle', 'drop', 'bunny'].includes(shape) ? 8 :
    shape === 'frog' && eyes === 'cute' ? -27 : shape === 'heart' ? -5 : 0
  const gloss = texture === 'gloss'
  const body = bodies[shape]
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
      {silhouette ? <svg viewBox="0 0 120 120"><path d={body} fill={silhouette}/></svg> :
      photo ? <img alt="" className="avatar-photo" draggable="false" src={photo}/> :
      <svg viewBox="0 0 120 120" width="100%" height="100%" overflow="visible">
        <defs>
          <radialGradient id={id+'body'} cx=".33" cy=".16" r="1.06">
            <stop stopColor={light}/><stop offset=".4" stopColor={mid}/>
            <stop offset=".78" stopColor={deep}/><stop offset="1" stopColor={dark}/>
          </radialGradient>
          {texture === 'gradient' && <linearGradient id={id+'fade'} x2=".28" y2="1">
            <stop stopColor={light}/><stop offset=".38" stopColor={mid}/>
            <stop offset="1" stopColor={['yellow', 'orange', 'coral', 'peach'].includes(color) ? '#f54b96' : '#6949ef'}/>
          </linearGradient>}
          {texture === 'grain' && <filter id={id+'grain'} colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency=".68" numOctaves="3" stitchTiles="stitch"/>
            <feColorMatrix type="saturate" values="0"/>
          </filter>}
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
        <g transform={beret || headwear ? 'translate(4 8) scale(.93)' : undefined}>
          <path d={body} fill={ref(texture === 'gradient' ? 'fade' : 'body')} />
          <g clipPath={ref('clip')}>
            <g filter={ref('soft')} fill="none">
              <path d={body} stroke={dark} strokeWidth="8" opacity=".46" transform="translate(-2 -3)"/>
              <path d={body} stroke="white" strokeWidth="5" opacity=".35" transform="translate(2 3)"/>
            </g>
            <path d={body} stroke="white" strokeWidth="2" fill="none" transform="translate(1 1)" opacity=".15"/>
            <ellipse cx="33" cy="30" rx="15" ry="5" transform="rotate(-43 33 30)" fill="white" opacity=".65" filter={ref('soft')}/>
            {gloss && <g fill="#fff" opacity=".74">
              <ellipse cx="39" cy="29" rx="13" ry="4.7" transform="rotate(-40 39 29)"/>
              <circle cx="23" cy="44" r="3"/>
              <path d={body} fill="none" stroke="white" strokeWidth="3" opacity=".5"/>
            </g>}
            {texture === 'grain' && <rect width="120" height="120" opacity=".2" filter={ref('grain')}/>}
          </g>
            <g transform={`translate(0 ${dy})`}>
              {eyes === 'slim' ? <g stroke="#191720" strokeWidth="3" fill={ref('glass')}>
                <path d="M17 51L55 55Q53 69 39 69T17 51ZM103 51L65 55Q67 69 81 69T103 51Z"/>
                <path d="M53 57Q60 54 67 57" fill="none"/>
              </g> : eyes === 'shades' ? <g transform="translate(6 6) scale(.9)">
                <path d="M12 47Q60 44 108 47L104 57H15Z" fill="#19151a"/>
                {[0, 1].map(i => <g key={i} transform={i ? 'translate(120 0) scale(-1 1)' : ''}>
                  <path d="M16 49Q32 46 55 50C55 63 51 75 36 75Q16 75 16 49" stroke="#151315" strokeWidth="4.6" fill={ref('glass')}/>
                  <path d="M23 52L35 51L25 65Q22 61 23 52M39 52H43L30 70L27 68Z" fill="white" opacity=".16"/>
                  <path d="M20 50Q36 48 52 51" stroke="white" strokeOpacity=".32" strokeWidth="1.8" fill="none"/>
                </g>)}
              </g> : <>
                {[0, 1].map(side => {
                  const rim = eyes === 'round' || (eyes === 'monocle' && side === 1)
                  const gap = dy === -27 ? 24 : eyes === 'cute' ? 11 : 18
                  const x = 60 + (side ? gap : -gap)
                  return <g key={side} transform={`translate(${x} 57)`}>
                    {expression === 'happy' || (expression === 'wink' && side === 1) ?
                      <path d="M-6 2Q0 -7 6 2" stroke="#19171c" strokeWidth="4" strokeLinecap="round" fill="none"/> :
                      <g transform={expression === 'focused' ? `rotate(${side ? 17 : -17})` : 'rotate(6)'}>
                        <ellipse rx={expression === 'wide' ? 7 : 5.2} ry={expression === 'focused' ? 4.7 : 7.6} fill={ref('glass')}/>
                        <circle cx="-1.7" cy="-3.3" r="1.25" fill="white" opacity=".38"/>
                      </g>}
                    {expression === 'focused' && <path d={side ? 'M-6 -8L6 -11' : 'M-6 -11L6 -8'}
                      stroke="#262022" strokeWidth="3" strokeLinecap="round"/>}
                    {rim && <g>
                      <ellipse cy="2" rx="14" ry="17" stroke={dark} strokeWidth="4" fill="none" opacity=".24"/>
                      <ellipse rx="14" ry="17" stroke={ref('ring')} strokeWidth="3.1" fill={ref('lens')}/>
                      <path d="M-9 -6q1-5 7-6" stroke="white" strokeWidth="2" strokeLinecap="round" fill="none" opacity=".65"/>
                    </g>}
                  </g>
                })}
                {eyes === 'round' && <path d="M56 56Q60 53 64 56" stroke="#201b19" fill="none" strokeLinecap="round" strokeWidth="3"/>}
                {eyes === 'monocle' && <path d="M90 67Q94 86 110 86" stroke="#251a17" fill="none" strokeWidth="3" strokeLinecap="round"/>}
              </>}
            </g>
            {speak && <ellipse cx="60" cy={shape === 'frog' ? 70 : 78 + dy} rx="5.5" ry="6" fill="#451b1a"/>}
            {bow && <g transform={`translate(60 ${shape === 'triangle' ? 103 : shape === 'capsule' ? 90 : 96})`}>
              <path d="M0 0C-22 -15 -25 -15 -24 0S-22 14 0 4C23 15 24 15 24 0S20 -12 0 0Z" fill={ref('glass')} stroke="#171617" strokeWidth="2"/>
              <rect x="-5.5" y="-6" width="11" height="14" rx="4" stroke="#141314" strokeWidth="2" fill={ref('glass')}/>
            </g>}
            {beret && <g transform="rotate(-15 45 12)">
              <path d="M17 25L71 22L68 30Q44 26 17 33Z" fill="#121216"/>
              <path d="M42 4L43 -3" stroke="#25232a" strokeWidth="5" strokeLinecap="round"/>
              <path d="M6 17Q9 0 42 1T80 18Q82 27 52 26L14 29Q3 29 6 17" fill={ref('glass')}/>
            </g>}
            {headwear === 'headphones' && <g>
              <path d="M8 61C5 1 115 1 112 61" stroke={ref('glass')} strokeWidth="8" fill="none"/>
              <path d="M11 45C26 5 94 5 109 45" stroke="#fff" opacity=".27" strokeWidth="2" fill="none"/>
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
        </g>
      </svg>}
    </motion.span>
  )
})
