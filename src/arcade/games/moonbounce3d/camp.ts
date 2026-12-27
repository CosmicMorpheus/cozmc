import { BoxGeometry, type BufferGeometry, CylinderGeometry, Mesh } from 'three'
import { createBonfire } from '../../gfx/bonfire'
import { brandPlates, type PlateSpec } from '../../gfx/brand'
import { LAYER } from '../../gfx/contract'
import { assemble, dress } from '../../gfx/materials'
import { type CreatePart, DIST, EYE, NET, NET_FRONT } from './contract'
import { breath, FIRE, FIRELIGHT, FIRE_MOST, land, SLOPE } from './terrain'

/* ============================================================
   THE CAMP: what makes this court COZMC's. All of it stands below the
   net and in front of the deck, where nothing of the game ever is, and
   none of it moves from its place:
     the Bonfire, on the soil at the bottom left (gfx/bonfire.ts), its
       light on the ground worked out in the soil's own shader;
     the site marker, a black board on a short stake at the bottom
       right, with the pixel infinity icon;
     two small enamel badges with the icon on the front legs.
   No wordmark: at its least allowed size it needs a black field far
   larger than anything below the net, so the icon stands in for it.
   The marks are the site's own picture, upright and untouched
   (gfx/brand.ts). Nothing here is tested by the game, and nothing here
   reaches above the front rail.
   ============================================================ */

/** The site marker: the middle of its icon as it is seen (classic pixels), how far towards the eye it stands, and the icon's width in world units. */
const MARKER = { x: 172, z: 24.5, icon: 8.4, edge: 0.3, top: 132.2 } as const
/** The badges: on the front legs at these posts, under the rail. */
const BADGES = [38.5, 150.5] as const, BADGE = 4.3

export const createCamp: CreatePart = ({ scene, mats, tier, brand }) => {
  const junk: { dispose(): void }[] = [], keep = <T extends { dispose(): void }>(o: T) => { junk.push(o); return o }
  /* What stands on the falling soil in front of the deck is below the world's Y = 0, where the shared materials show nothing: so it is drawn as the
     stones there are, in the world's own layer, darker towards us, with the Bonfire's light on it. */
  const fire = { value: FIRE_MOST }
  const ground = mats.real({ world: true, own: 'bounce camp', patch: shader => {
    shader.uniforms.fire = fire
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${FIRELIGHT}`).replace('#include <opaque_fragment>', `
      outgoingLight *= mix(1.15, 0.72, smoothstep(5.0, 30.0, ${DIST.toFixed(2)} - vViewPosition.z));
      outgoingLight += firelight(vec3(${EYE.x}.0, ${EYE.y}.0, ${DIST.toFixed(2)}) - vViewPosition, normal) * material.diffuseContribution * 0.3183;
      #include <opaque_fragment>`)
  } })

  /* ---- the Bonfire: stones, two burnt logs and one flame. Its solid part lies on the slope; the flame stands upright. ---- */
  const bonfire = createBonfire(mats, tier, { across: FIRE.across, detail: 'card', ring: 'stones' }), [solid, flame] = bonfire.object.children as [Mesh, Mesh]
  solid.material = ground; solid.layers.set(LAYER.world); solid.receiveShadow = tier.shadows; solid.rotation.x = SLOPE; solid.renderOrder = -19
  bonfire.object.position.set(FIRE.x, land(FIRE.x, FIRE.z), FIRE.z); bonfire.object.scale.set(1, FIRE.squat, 1)
  flame.position.y = -0.25                                                  // its foot down among the logs
  scene.add(bonfire.object)

  /* ---- the site marker's board and stake ---- */
  const k = 1 - MARKER.z / DIST, x = EYE.x + (MARKER.x - EYE.x) * k, side = MARKER.icon + 2 * MARKER.edge
  const top = EYE.y + (72 - MARKER.top) * k, mid = top - 0.25 - side / 2, foot = land(x, MARKER.z) - 0.4      // top: the board's own upper edge
  const parts: BufferGeometry[] = [
    dress(new BoxGeometry(side + 0.5, side + 0.5, 0.5).translate(x, mid, MARKER.z - 0.3), 'paint', { color: '#141416', rough: 0.6, wear: 0.5, dust: 0.25, size: 5 }),
    dress(new CylinderGeometry(0.34, 0.4, mid - foot, 5, 1, true).translate(x, (mid + foot) / 2, MARKER.z - 0.75), 'titanium', { wrap: 'y', size: 2.4, dust: 0.5, wear: 0.5 }),
  ]
  const post = new Mesh(keep(assemble(parts, { low: 1.2, floor: foot + 0.4 })), ground)
  post.layers.set(LAYER.world); post.castShadow = false; post.receiveShadow = tier.shadows; post.renderOrder = -19; post.frustumCulled = false
  scene.add(post)

  /* ---- the marks: one mesh, one draw call ---- */
  const specs: PlateSpec[] = [
    { x, y: mid, z: MARKER.z, w: MARKER.icon, field: MARKER.edge / MARKER.icon, glow: 0.7, finish: 'board' },
    ...BADGES.map(bx => ({ x: bx, y: NET - 1.25 - BADGE / 2 - 0.12, z: NET_FRONT + 1.45, w: BADGE, field: 0.12 / BADGE, glow: 0.5, finish: 'enamel' as const })),
  ]
  const plates = brandPlates(brand, mats, 'icon', specs)
  keep(plates.geometry); keep(plates.material)
  plates.material.clippingPlanes = null                                    // the marker stands below the world's Y = 0
  plates.frustumCulled = false; plates.renderOrder = 5
  scene.add(plates)

  return {
    update(f) {
      const seconds = f.calm || f.still ? 0 : f.now / 1000
      bonfire.update(seconds); fire.value = FIRE_MOST * breath(seconds)
    },
    showAll() { bonfire.showAll(); post.visible = plates.visible = true },
    dispose() { bonfire.dispose(); for (const o of junk) o.dispose() },
  }
}
