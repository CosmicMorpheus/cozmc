import type { Mesh } from 'three'
import { createBonfire } from '../../gfx/bonfire'
import { LAYER } from '../../gfx/contract'
import { type CreatePart, DIST, EYE } from './contract'
import { breath, FIRE, FIRELIGHT, FIRE_MOST, land, SLOPE } from './terrain'

/* ============================================================
   THE CAMP: the Bonfire, on the soil at the bottom left, below the net
   and in front of the deck, where nothing of the game ever is
   (gfx/bonfire.ts). Its light on the ground is worked out in the soil's
   own shader (terrain.ts). COZMC's mark is on the large sign (sign.ts):
   anything that fits below the net is too small for it to be read.
   ============================================================ */

export const createCamp: CreatePart = ({ scene, mats, tier }) => {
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

  return {
    update(f) {
      const seconds = f.calm || f.still ? 0 : f.now / 1000
      bonfire.update(seconds); fire.value = FIRE_MOST * breath(seconds)
    },
    showAll() { bonfire.showAll() },
    dispose() { bonfire.dispose() },
  }
}
