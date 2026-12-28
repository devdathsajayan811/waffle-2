import React, { useId, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

// The truck and roads are 3D renders made with the same camera angle and lighting as the shelf and the cart.
// The dashes are drawn here, on the roads' centre lines, so they can run from the warehouse to the cart.

interface Route {
  /** Centre line of the road, in the scene's own units. Must match the rendered road. */
  path: string;
  dashes: number;
}
interface Truck {
  /** Where the middle of the truck meets the road */
  x: number;
  y: number;
  scale: number;
}
interface SceneProps {
  height: number;
  road: string;
  routes: Route[];
  trucks: Truck[];
  className?: string;
  children: React.ReactNode;
}

const DRIVE_IN = { duration: 0.9, ease: [0.22, 1, 0.36, 1] as const };

const Scene: React.FC<SceneProps> = ({ height, road, routes, trucks, className = '', children }) => {
  const reduceMotion = useReducedMotion();
  const maskId = useId();
  // Each hover starts the dashes again from the warehouse
  const [run, setRun] = useState(0);
  const dashWidth = 3.4 * Math.max(...trucks.map((t) => t.scale)) ** 0.5;

  return (
    <div
      aria-hidden
      className={`relative w-full ${className}`}
      style={{ aspectRatio: `600 / ${height}` }}
      onMouseEnter={() => setRun((n) => n + 1)}
    >
      {children}
      <svg viewBox={`0 0 600 ${height}`} className="absolute inset-0 w-full h-full overflow-visible" fill="none">
        <image href={road} width="600" height={height} />
        {/* Up by the thickness of the road, onto its surface */}
        <g transform="translate(0 -2.8)">
          {routes.map(({ path, dashes }, i) => (
            <g key={path}>
              <mask id={`${maskId}-${i}`} maskUnits="userSpaceOnUse" x="0" y="0" width="600" height={height}>
                <motion.path
                  key={run}
                  d={path}
                  stroke="#fff"
                  strokeWidth="12"
                  initial={reduceMotion ? false : { pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 1.1, delay: run ? 0 : 0.3, ease: 'easeInOut' }}
                />
              </mask>
              {/* One unit per dash, with half a gap at each end, so the line is centred on the road */}
              <path
                d={path}
                pathLength={dashes}
                stroke="#E08F1F"
                strokeWidth={dashWidth}
                strokeLinecap="round"
                strokeDasharray="0.44 0.56"
                strokeDashoffset="-0.28"
                mask={`url(#${maskId}-${i})`}
              />
            </g>
          ))}
          {trucks.map(({ x, y, scale }) => (
            <g key={x} transform={`translate(${x} ${y}) scale(${scale})`}>
              <motion.g
                initial={reduceMotion ? false : { x: -46, y: -12, opacity: 0 }}
                animate={{ x: 0, y: 0, opacity: 1 }}
                transition={DRIVE_IN}
              >
                <image href="/assets/delivery-truck.webp" x="-130" y="-148" width="280" height="220" />
              </motion.g>
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
};

const picture = 'soft-edges absolute aspect-square';

/** For a branch: warehouse, delivery, your cart. */
export const DeliveryScene: React.FC<{ className?: string }> = ({ className }) => (
  <Scene
    className={className}
    height={256}
    road="/assets/road-delivery.webp"
    routes={[{ path: 'M212 199 C244 205 284 214 322 220 C350 224 374 225 396 221', dashes: 11 }]}
    trucks={[{ x: 303, y: 217, scale: 0.8 }]}
  >
    <img src="/assets/stockroom.jpg" alt="" className={`${picture} left-0 top-0 h-full`} />
    <img src="/assets/food-cart.jpg" alt="" className={`${picture} right-0 top-0 h-full`} />
  </Scene>
);

/** For management: one warehouse supplying every cart. */
export const NetworkScene: React.FC<{ className?: string }> = ({ className }) => (
  <Scene
    className={className}
    height={290}
    road="/assets/road-network.webp"
    routes={[
      { path: 'M200 223 C238 230 262 206 280 176 C292 154 302 134 318 118', dashes: 12 },
      { path: 'M274 186 C312 150 400 158 478 172', dashes: 14 },
      { path: 'M200 223 C240 232 300 264 358 276', dashes: 11 },
    ]}
    trucks={[
      { x: 388, y: 160, scale: 0.38 },
      { x: 283, y: 250, scale: 0.38 },
    ]}
  >
    <img src="/assets/stockroom.jpg" alt="" className={`${picture} left-0 top-[8%] w-[42.7%]`} />
    {[
      ['47%', '-6%'],
      ['75%', '17%'],
      ['55%', '55%'],
    ].map(([left, top]) => (
      <img key={left} src="/assets/food-cart.jpg" alt="" className={`${picture} w-[25%]`} style={{ left, top }} />
    ))}
  </Scene>
);
