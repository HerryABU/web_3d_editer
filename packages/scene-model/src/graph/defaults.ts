import type { ComponentMap, ComponentType } from '../types/index.ts';

export function defaultComponent<K extends ComponentType>(type: K): ComponentMap[K] {
  switch (type) {
    case 'transform': return { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] } as ComponentMap[K];
    case 'mesh': return { shape: 'box', radius: 0.5, width: 1, height: 1, depth: 1, segments: 24, vertices: '[-1,-1,0, 1,-1,0, 0,1,0]' } as ComponentMap[K];
    case 'material': return { color: '#7aa2f7', roughness: 0.4, metalness: 0.1, wireframe: false } as ComponentMap[K];
    case 'light': return { type: 'directional', color: '#ffffff', intensity: 1 } as ComponentMap[K];
    case 'camera': return { fov: 60, near: 0.1, far: 1000, orbitRadius: 10, autoRotate: false, autoRotateSpeed: 0.6, active: true } as ComponentMap[K];
    case 'rigidbody': return { type: 'dynamic', mass: 1, friction: 0.5, restitution: 0.3, shape: 'auto', forceExpression: '0', forceAxis: 'y' } as ComponentMap[K];
    case 'behavior': return { blueprintId: '' } as ComponentMap[K];
    case 'geo3d': return {
      presetId: 'point-helix',
      expressions: { x: 'a*cos(t)', y: 'a*sin(t)', z: 'h*t/(2*pi)' },
      parameters: { a: 2, h: 1.5 },
      domain: { u: [0, 12.566370614359172], samples: 120 },
      animation: { speed: 1, loop: true, mode: 'move', tMin: 0, tMax: 12.566370614359172 },
      color: '#f59e0b',
    } as unknown as ComponentMap[K];
  }
}
