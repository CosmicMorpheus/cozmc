/* "Symbolism & Character" of the twelve Zodiac artworks: BEX's meanings, shown below each picture in the gallery's larger view (Mark's
   decision, 30 Dec 2026). The words are those of the guide (COZMC StarPrints, "Symbolism & Character Guide", pages 3 to 14), unchanged to
   the letter: don't correct, shorten or add anything here. tests/gallery.test.ts holds a checksum of each text.
   Only the guide's line breaks are gone, and its apostrophes are all curly, as in the gallery's other texts.
     glance   in the guide's own words: the sign, its quality and element, its ruler, the gemstone
     text     the paragraphs in their order; what stands between ** and ** is bold in the guide
   A file of its own, fetched only when one of these artworks is opened (src/tabs/Gallery.tsx). */
import type { ArtworkMeaning } from '../types'

export const ZODIAC_SYMBOLISM: Record<string, ArtworkMeaning> = {
  'bex-v31-aries': {
    glance: ['Aries', 'cardinal fire', 'ruled by Mars', 'bloodstone'],
    text: [
      '**The ram horns** establish Aries immediately. Their heavy curves and scorched edges communicate force, resilience and the willingness to meet an obstacle head-on.',
      '**The volcanic landscape** makes this a world of beginnings: fire breaks existing ground and creates new terrain. That is a strong visual expression of the Pathfinder.',
      '**The chest compass** gives the character direction and purpose. Aries is equipped to find a route through difficult country.',
      '**Crimson** communicates courage, urgency and passion; **flame orange** adds motion and enthusiasm; **sun yellow**, especially in the stitching and highlights, brings hope and forward momentum.',
      '**Bloodstone:** The polished green stone contains irregular red inclusions. Visually, it holds the scarf’s fiery red inside a grounding green surface.',
      '**Why this sign:** Bloodstone is a traditional Aries zodiac stone. In this Pathfinder, its red marks can symbolize the cost of brave action, while the green body supplies an earthy counterweight to fiery urgency. It makes a fitting emblem for courage that remains purposeful and grounded.',
      '**Look closely:** Compass-star motifs repeat on the horn bands and chest instrument. The gold chevrons and angular embroidery reinforce the sense of forward movement.',
      '**Character reading:** The guardian who takes the first step. Their growth would involve learning when courage needs patience, preparation or someone else’s guidance.',
    ],
  },
  'bex-v31-taurus': {
    glance: ['Taurus', 'fixed earth', 'ruled by Venus', 'sapphire'],
    text: [
      '**The broad bull horns and frontal pose** make Taurus feel firmly planted and difficult to move.',
      '**Oak leaves** appear in the hair, embroidery, armor and gemstone setting. Their repetition suggests endurance, protection and a life built slowly.',
      '**Moss and small flowers growing among the locs** make this guardian part of the forest’s living ecosystem. Strength and tenderness occupy the same portrait.',
      '**The forest and waterfall** suggest a place worth tending and protecting - a home, rather than a destination to conquer.',
      '**Forest green** represents growth and stability; **blush pink** brings affection and gentleness; **cream** suggests comfort, warmth and shelter. The moss-brown locs strengthen that earthy connection.',
      '**Sapphire:** Its royal blue adds a clear, steady focal point among the greens. In this character, it can represent loyalty, discernment and a promise kept.',
      '**Why this sign:** Sapphire is a traditional Taurus zodiac stone. Its established lore includes truth, sincerity and faithfulness. Those qualities suit the Keeper’s loyalty and reliability. Within the portrait, its steady blue provides a visual center among living greens: something precious held safely within the oak-leaf setting.',
      '**Look closely:** The oak theme extends into the gold horn bands and smaller fittings. The Keeper’s identity is repeated through their belongings.',
      '**Character reading:** The one who preserves what matters. Their challenge is allowing change without feeling that everything safe is being taken away.',
    ],
  },
  'bex-v31-gemini': {
    glance: ['Gemini', 'mutable air', 'ruled by Mercury', 'agate'],
    text: [
      '**The twins looking in opposite directions** communicate multiple perspectives, shared awareness and the ability to consider more than one possibility.',
      '**Their contrasting locs and scarves** establish distinct personalities within a connected pair.',
      '**The wing ornaments at their temples** evoke the swift messenger imagery associated with Hermes/Mercury. Ancient representations of Hermes use winged headwear and footwear to express speed and movement between places.',
      '**Lemon yellow** suggests alertness, curiosity and lively thought; **sky blue** adds openness and communication; **white or ivory** connects the two palettes and brings clarity.',
      '**Agate:** The twin pendants represent **two neighboring slices of one stone**, with corresponding bands. They express separate identities that share an underlying structure.',
      '**Why this sign:** Agate is a traditional Gemini zodiac stone. The paired slices make the connection unusually specific: one layered stone becomes two related, distinct viewpoints. The changing bands can suggest an adaptable, many-sided mind, while their repeated structure gives the Messengers a shared identity beneath their contrasting appearances.',
      '**Look closely:** Their armor differs: curved plates and a straighter strap on one, more angular panels and a diagonal fastening on the other. The fine veins in the wing-like shoulder panels add another airy detail. Paired observatories in the background repeat the theme of two viewpoints.',
      '**Character reading:** Translators, connectors and collectors of possibilities. Their challenge is turning abundant information into understanding - and deciding which message matters.',
    ],
  },
  'bex-v31-cancer': {
    glance: ['Cancer', 'cardinal water', 'ruled by the Moon', 'emerald'],
    text: [
      '**The shell hood and crab-claw shoulder armor** turn the crab’s protective anatomy into clothing. This guardian carries shelter with them.',
      '**The full moon and moving sea** connect the setting to Cancer’s lunar identity and the changing rhythms of feeling.',
      '**The lantern** is especially meaningful. Against the cold, restless ocean, it offers warmth, a way home and a light someone has kept burning.',
      '**Silver** suggests reflected moonlight and intuition; **pearl white** brings softness and reassurance; **ice blue** communicates water, sensitivity and quiet watchfulness.',
      '**Emerald:** The green focal point adds life and growth to the cool maritime palette. It can represent the living heart of the protector.',
      '**Why this sign:** Emerald is a traditional Cancer zodiac stone. In the Nurturer’s portrait, living green can symbolize what care protects and helps grow. Its placement above the warm lantern makes an especially fitting character pairing: the emerald represents the life being cherished, while the lantern expresses the care offered to it.',
      '**Look closely:** Wave shapes continue from the ocean into the scarf embroidery. Coral brings living marine growth into the hair and shell silhouette. Cancer’s locs are free of pearls, distinguishing the character from Pisces.',
      '**Character reading:** A fiercely attentive caregiver. Their challenge is protecting others while recognizing that they also need rest, safety and care.',
    ],
  },
  'bex-v31-leo': {
    glance: ['Leo', 'fixed fire', 'ruled by the Sun', 'onyx'],
    text: [
      '**The enormous golden mane** translates the lion into flowing locs.',
      '**The radiating crown** resembles solar rays, connecting leadership with the Sun.',
      '**The lion medallion** gives the sign an unmistakable emblem at the chest, reinforcing courage and dignity.',
      '**Gold** represents radiance, generosity and worth; **tangerine** brings joyful energy; **royal purple** adds ceremony, imagination and authority.',
      '**Onyx:** The deep black stone gives the luminous portrait a still, grounded center. The stone can suggest inner composure beneath a powerful outward presence.',
      '**Why this sign:** Onyx is a traditional Leo zodiac stone. For the Radiant Heart it offers a symbolic balance to the solar gold: quiet self-possession beneath outward brilliance. The jewel’s darkness echoing the eclipse can suggest that Leo’s worth persists even when light or applause is temporarily obscured. This balancing meaning is a reading of the artwork.',
      '**Look closely:** The onyx visually echoes the **dark center of the eclipse**. That creates a lovely relationship between the jewel and the sky: darkness and brilliance belong to the same image. The leaf embroidery adds a living, growing counterpart to the solar metalwork.',
      '**Character reading:** Someone whose presence can strengthen everyone around them. Their growth involves finding self-worth that remains steady even when admiration or attention fades.',
    ],
  },
  'bex-v31-virgo': {
    glance: ['Virgo', 'mutable earth', 'ruled by Mercury', 'carnelian'],
    text: [
      '**The goggles, measuring tools, plans and mechanical projector** show intelligence put to work.',
      '**The wheat motifs** preserve Virgo’s harvest identity within an inventive character. They connect careful effort with something useful and life-sustaining.',
      '**The projected wheat plant surrounded by gears and geometry** joins nature with technology. The invention can be read as an attempt to understand and support growth.',
      '**Sage green** suggests care and measured growth; **wheat gold** represents nourishment and the results of effort; **earth brown** grounds the character in materials and craftsmanship. The auburn locs add warmth to the precise equipment.',
      '**Carnelian:** Its orange-red glow supplies a small center of creative energy within the restrained earth palette.',
      '**Why this sign:** Carnelian is a traditional Virgo zodiac stone. Its warm, ember-like color makes a fitting symbol for the Inventor’s impulse to create. Set among precise tools, wheat and earth tones, it can represent putting analysis into action: the energy to build something useful rather than leaving every idea on the drawing board.',
      '**Hidden detail:** The **tiny star on the lower wheat pin represents Spica**. This is a particularly fitting reference because Spica’s name refers to an ear of grain, and it is Virgo’s brightest star.',
      '**Look closely:** Wheat repeats in the hair, collar and projection. The Virgo glyph is visible on the shoulder.',
      '**Character reading:** Someone who expresses care through making things work better. Their challenge is accepting useful, imperfect progress without endlessly withholding approval.',
    ],
  },
  'bex-v31-libra': {
    glance: ['Libra', 'cardinal air', 'ruled by Venus', 'peridot'],
    text: [
      '**The level scales** communicate fairness, weighing alternatives and responsibility for a judgment.',
      '**The bridges and settlements on opposite sides** extend that idea into the environment. The scene suggests a connection between separated people or perspectives.',
      '**The carefully balanced composition** makes harmony something the picture performs, as well as something it depicts.',
      '**Rose pink** suggests affection and cooperation; **powder blue** brings calm communication; **lavender** offers a meeting point between warmer and cooler colors. These colors appear as rich pink, blue and violet currents through the galaxy scarf.',
      '**Peridot:** The olive-green stone provides a fresh focal point against the purples. It can suggest renewal and a clear intention within complicated relationships.',
      '**Why this sign:** Older lists pair Libra with chrysolite. That historical name covered several gems, including peridot; peridot carries this Libra association in the collection. For the Harmonizer, its fresh green can suggest renewal after conflict and a clear intention within complex relationships. Repeating it in the brow ornament and clasp visually unifies the design.',
      '**Small detail:** The tiny brow stone is also peridot, deliberately echoing the larger scarf clasp. The brow stone sits on the viewer’s right.',
      '**Look closely:** The Libra glyph sits on the chest, while crescents and celestial geometry repeat across the armor and scales. The black-cherry locs connect the warm wood to the purple surroundings.',
      '**Character reading:** A mediator who can make room for different voices. Their challenge is making a necessary choice even when agreement is impossible.',
    ],
  },
  'bex-v31-scorpio': {
    glance: ['Scorpio', 'fixed water', 'traditionally ruled by Mars, with Pluto used in modern astrology', 'beryl'],
    text: [
      '**The enormous curved scorpion tail and suspended droplet** communicate concentrated power, defense and consequences.',
      '**The hood** creates privacy and selective revelation.',
      '**The cavern, dark water and luminous crystals** make the environment feel like a hidden world waiting to be investigated.',
      '**The chest lens** is a strong expression of The Seeker: looking more closely, examining what others miss and searching beneath appearances.',
      '**Black** suggests privacy and the unknown; **burgundy** adds emotional depth; **deep red** brings intensity and resolve. The cool cyan environment provides a striking counterbalance.',
      '**Beryl:** The pendant features aquamarine-blue beryl. Aquamarine is a blue to green-blue variety of beryl. Its transparent appearance creates a compelling visual contrast with the concealed figure.',
      '**Why this sign:** Beryl is a traditional Scorpio zodiac stone; the older pairing names the mineral family rather than one required color variety. The blue-green variety is especially suited to the Seeker’s watery, hidden realm. The contrast between a transparent jewel and a concealed figure can symbolize the wish to see clearly beneath protective layers.',
      '**Look closely:** The hanging rectangular gemstone and the round chest lens are separate objects with different roles. The cold blue light connects the stone, tail and subterranean water.',
      '**Character reading:** Someone willing to enter difficult, concealed places in pursuit of truth. Their challenge is keeping discernment from hardening into suspicion or a need to control every uncertainty.',
    ],
  },
  'bex-v31-sagittarius': {
    glance: ['Sagittarius', 'mutable fire', 'ruled by Jupiter', 'golden topaz'],
    text: [
      '**The bow, arrows and quiver** identify the Archer. Symbolically, an arrow joins a chosen aim with the willingness to act.',
      '**The distant mountains and illuminated route through them** create a landscape of possibility.',
      '**The shooting star** repeats the arrow’s movement across the sky: a distant direction that draws the eye onward.',
      '**The eagle ornament** suggests far sight and freedom. There is also a fitting mythological connection: the eagle is associated with Jupiter, Sagittarius’s ruling planet. The connection offers an additional mythological interpretation of the ornament.',
      '**Violet** suggests imagination and the search for meaning; **royal blue** gives the journey breadth and aspiration; **turquoise** adds freshness and openness. The orange feathers and golden lighting retain the sign’s fire.',
      '**Golden topaz:** A warm, concentrated light at the chest, held in a compass-like setting. It can suggest optimism guided by purpose.',
      '**Why this sign:** Topaz is a traditional Sagittarius zodiac stone; the golden variety suits its fire-sign character. Its warm brightness suits the Wanderer’s optimism and appetite for discovery. Placed within a compass-like setting, the jewel can stand for an inner conviction that guides exploration, giving freedom a direction without fixing the entire journey in advance.',
      '**Look closely:** The compass-star earring, chest setting and star on the bow repeat the navigation theme. Together, these details connect the Wanderer’s earthly journey with a celestial path.',
      '**Character reading:** An explorer who wants experience to become wisdom. Their challenge is balancing freedom with commitment and remembering that other people may travel at a different pace.',
    ],
  },
  'bex-v31-capricorn': {
    glance: ['Capricorn', 'cardinal earth', 'ruled by Saturn', 'ruby'],
    text: [
      '**The tall ridged horns** establish the goat identity.',
      '**The mountains, steep approaches and monumental kingdom** give ambition a physical setting. They also show what patient construction can accomplish.',
      '**The measured gold geometry on the chest** reinforces planning, proportion and a mind comfortable with structure.',
      '**Charcoal** communicates seriousness and restraint; **walnut brown** suggests endurance and practical materials; **pine green** adds persistence and life in a demanding environment. The cool-espresso locs give the warmer horns and face clear separation.',
      '**Ruby:** The red jewel introduces passion beneath the controlled exterior. It can suggest the private motivation that keeps the Builder working.',
      '**Why this sign:** Ruby is a traditional Capricorn zodiac stone. In the Builder, its vivid red gives restrained earth colors a concentrated source of warmth. It can suggest dedication and the personal passion beneath discipline: a reminder that lasting work needs a reason that matters to its maker, as well as a plan.',
      '**Hidden connection:** The **overlapping shoulder scales reference Capricorn’s sea-goat identity**. The mountain goat is obvious; the aquatic half is carried more subtly through the teal-green scale mail.',
      '**Look closely:** Small architectural arches repeat along the scarf border, echoing the built structures behind the guardian.',
      '**Character reading:** Someone who creates things that can outlast them. Their challenge is allowing worth, connection and rest to exist independently of achievement.',
    ],
  },
  'bex-v31-aquarius': {
    glance: ['Aquarius', 'fixed air', 'traditionally ruled by Saturn, with Uranus used in modern astrology', 'garnet'],
    text: [
      '**The bronze vessel and flowing celestial stream** establish the Water Bearer. Despite that imagery, Aquarius belongs to the air signs.',
      '**The stream made of stars** lets the vessel carry something beyond ordinary water. The stream can represent shared knowledge, possibility or inspiration being released into the world.',
      '**The floating city** gives the character’s vision a community-scale setting.',
      '**Electric blue** suggests invention and mental energy; **turquoise** creates movement and connection; **silver** adds clarity and an otherworldly quality. The silver-white locs make this character especially distinctive.',
      '**Garnet:** The wine-red stone introduces warmth into the cool palette. It can represent the personal conviction or caring motive beneath an expansive idea.',
      '**Why this sign:** Garnet is a traditional Aquarius zodiac stone, historically associated with friendship. That is a particularly fitting connection for the Visionary: ideas gain purpose through the people they serve. The warm wine-red jewel can symbolize human connection at the center of a cool, expansive cosmic design.',
      '**Hidden detail:** The **four small stars in a Y shape on the vessel** represent Aquarius’s Water Jar asterism. The real Water Jar is a small four-star pattern in the constellation.',
      '**Look closely:** The vessel, scarf and shoulder armor all carry flowing lines or star patterns, making the character’s clothing part of the same visual system.',
      '**Character reading:** Someone who imagines a better arrangement for the wider world. Their challenge is remaining connected to individual people while thinking on such a large scale.',
    ],
  },
  'bex-v31-pisces': {
    glance: ['Pisces', 'mutable water', 'traditionally ruled by Jupiter, with Neptune used in modern astrology', 'amethyst'],
    text: [
      '**The two fish moving in opposing directions** preserve Pisces’s central symbol and suggest different currents held within one experience.',
      '**The golden fish and silver-blue fish** create a warm/cool dialogue. They can invite a reading of outer and inner worlds, awareness and dreaming, or different emotional states; the imagery invites multiple readings rather than one fixed meaning for each fish.',
      '**The translucent fins filled with star-like light** soften the boundary between an underwater world and a cosmic one.',
      '**Seafoam green** suggests gentleness and renewal; **lilac** supports imagination and dreamlike sensitivity; **teal** adds depth and emotional steadiness. The smoky-plum locs tie the face to the lilac fins and ribbons.',
      '**Amethyst:** The violet teardrop reinforces the contemplative atmosphere. Its placement below the crescent links the jewel visually with night and inward attention.',
      '**Why this sign:** Amethyst is a traditional Pisces zodiac stone. Its violet coloring links the Dreamer to the portrait’s lilac fins, ribbons and night imagery. That repeated color can suggest contemplation and imagination, with the solid, carefully cut jewel providing a visual anchor amid fluid forms: a dream given something tangible to hold.',
      '**Look closely:** Pearls follow curved locs and fine chains rather than simply floating in the hair. The bubbles, flowing ribbons, wave engravings and opposing fish all continue the circular movement.',
      '**Character reading:** Someone able to imagine possibilities and recognize feelings that are difficult to express. Their challenge is preserving boundaries and turning inspiration into something they can live or share.',
    ],
  },
}
