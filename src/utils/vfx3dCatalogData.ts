// Generated from src/vendor/vfx3d/catalog.json (MIT 00GameDevs VFX Library)
export interface RawVfx3dCatalogItem {
  id: string;
  folder: string;
  file: string;
  nameEn: string;
  category: string;
  schools: string[];
  loadLevel: string;
  integrationType: string;
  requiredRenderHook: boolean;
  hasAttachWeapon: boolean;
  defaultColor?: string;
  secondaryColor?: string;
  defaultDuration: number;
}

export const RAW_VFX3D_CATALOG_ITEMS: RawVfx3dCatalogItem[] = [
  {
    "id": "fireball",
    "folder": "projectiles",
    "file": "effects/projectiles/fireball.js",
    "nameEn": "Blazing Fireball",
    "category": "projectile",
    "schools": [
      "fire"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": true,
    "hasAttachWeapon": false,
    "defaultColor": "#ff823e",
    "defaultDuration": 5
  },
  {
    "id": "plasma-bolt",
    "folder": "projectiles",
    "file": "effects/projectiles/plasma-bolt.js",
    "nameEn": "Plasma Dart",
    "category": "projectile",
    "schools": [],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#73e3ff",
    "defaultDuration": 5
  },
  {
    "id": "ice-shard",
    "folder": "projectiles",
    "file": "effects/projectiles/ice-shard.js",
    "nameEn": "Frostcrystal Dart",
    "category": "projectile",
    "schools": [
      "ice"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultDuration": 4.5
  },
  {
    "id": "arcane-missile",
    "folder": "projectiles",
    "file": "effects/projectiles/arcane-missile.js",
    "nameEn": "Runic Crystal Missiles",
    "category": "projectile",
    "schools": [
      "arcane"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#c99aff",
    "defaultDuration": 5
  },
  {
    "id": "continuous-beam",
    "folder": "beams",
    "file": "effects/beams/continuous-beam.js",
    "nameEn": "Threadwoven Beam",
    "category": "beam",
    "schools": [],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#ff6555",
    "defaultDuration": 5
  },
  {
    "id": "pulse-beam",
    "folder": "beams",
    "file": "effects/beams/pulse-beam.js",
    "nameEn": "Ringpulse Ray",
    "category": "beam",
    "schools": [],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#71e7dc",
    "defaultDuration": 5
  },
  {
    "id": "charged-beam",
    "folder": "beams",
    "file": "effects/beams/charged-beam.js",
    "nameEn": "Charged Light Cannon",
    "category": "beam",
    "schools": [],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#f6c76c",
    "defaultDuration": 5
  },
  {
    "id": "arc-ray",
    "folder": "beams",
    "file": "effects/beams/arc-ray.js",
    "nameEn": "Forked Lightning Stream",
    "category": "beam",
    "schools": [
      "storm"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#2878ff",
    "defaultDuration": 5
  },
  {
    "id": "healing-field",
    "folder": "area",
    "file": "effects/area/healing-field.js",
    "nameEn": "Healing Sigil",
    "category": "area",
    "schools": [
      "light"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#86e9b2",
    "defaultDuration": 5
  },
  {
    "id": "burning-ground",
    "folder": "area",
    "file": "effects/area/burning-ground.js",
    "nameEn": "Flame-Etched Ground",
    "category": "area",
    "schools": [
      "fire"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#ff914a",
    "defaultDuration": 5
  },
  {
    "id": "frost-field",
    "folder": "area",
    "file": "effects/area/frost-field.js",
    "nameEn": "Sixfold Frost Sigil",
    "category": "area",
    "schools": [
      "ice"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#9bdfff",
    "defaultDuration": 5
  },
  {
    "id": "magic-barrier",
    "folder": "area",
    "file": "effects/area/magic-barrier.js",
    "nameEn": "Runic Mesh Barrier",
    "category": "area",
    "schools": [
      "arcane"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#bba3ff",
    "defaultDuration": 5
  },
  {
    "id": "fire-explosion",
    "folder": "explosions",
    "file": "effects/explosions/fire-explosion.js",
    "nameEn": "White-Hot Fireburst",
    "category": "burst",
    "schools": [
      "fire"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#ff5c26",
    "defaultDuration": 2.8
  },
  {
    "id": "energy-burst",
    "folder": "explosions",
    "file": "effects/explosions/energy-burst.js",
    "nameEn": "Lightning Arc Burst",
    "category": "burst",
    "schools": [
      "storm"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#2878ff",
    "defaultDuration": 2.8
  },
  {
    "id": "shockwave",
    "folder": "explosions",
    "file": "effects/explosions/shockwave.js",
    "nameEn": "Dust-Raising Shockwave",
    "category": "burst",
    "schools": [],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#f0cf9d",
    "defaultDuration": 2.8
  },
  {
    "id": "ice-shatter",
    "folder": "explosions",
    "file": "effects/explosions/ice-shatter.js",
    "nameEn": "Shattering Frostburst",
    "category": "burst",
    "schools": [
      "ice"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#b8e5ff",
    "defaultDuration": 2.8
  },
  {
    "id": "wind-vortex",
    "folder": "vortices",
    "file": "effects/vortices/wind-vortex.js",
    "nameEn": "Leaf-Swept Vortex",
    "category": "vortex",
    "schools": [
      "wind"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#a4dfd1",
    "defaultDuration": 5
  },
  {
    "id": "dust-devil",
    "folder": "vortices",
    "file": "effects/vortices/dust-devil.js",
    "nameEn": "Sand-Swept Vortex",
    "category": "vortex",
    "schools": [
      "sand"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#dcbb87",
    "defaultDuration": 5
  },
  {
    "id": "fire-vortex",
    "folder": "vortices",
    "file": "effects/vortices/fire-vortex.js",
    "nameEn": "Flame-Swept Vortex",
    "category": "vortex",
    "schools": [
      "fire"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#ff884b",
    "defaultDuration": 5
  },
  {
    "id": "energy-vortex",
    "folder": "vortices",
    "file": "effects/vortices/energy-vortex.js",
    "nameEn": "Runic Ring Vortex",
    "category": "vortex",
    "schools": [
      "arcane"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#bba5ff",
    "defaultDuration": 5
  },
  {
    "id": "smoke-column",
    "folder": "smoke",
    "file": "effects/smoke/smoke-column.js",
    "nameEn": "Billowing Smoke Column",
    "category": "smoke",
    "schools": [],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#aeb9cb",
    "defaultDuration": 5
  },
  {
    "id": "ground-fog",
    "folder": "smoke",
    "file": "effects/smoke/ground-fog.js",
    "nameEn": "Ground-Hugging Mist",
    "category": "smoke",
    "schools": [],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#a6c9ca",
    "defaultDuration": 5
  },
  {
    "id": "steam-jet",
    "folder": "smoke",
    "file": "effects/smoke/steam-jet.js",
    "nameEn": "Rising Steam Jet",
    "category": "smoke",
    "schools": [
      "water"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#d1dfe8",
    "defaultDuration": 5
  },
  {
    "id": "smoke-puff",
    "folder": "smoke",
    "file": "effects/smoke/smoke-puff.js",
    "nameEn": "Dispersing Smoke Puff",
    "category": "smoke",
    "schools": [],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#b1afc8",
    "defaultDuration": 3.5
  },
  {
    "id": "flame-surge",
    "folder": "explosions",
    "file": "effects/explosions/flame-surge.js",
    "nameEn": "Surging Flame Tide",
    "category": "burst",
    "schools": [
      "fire"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#ff823e",
    "defaultDuration": 3
  },
  {
    "id": "frost-wheel",
    "folder": "projectiles",
    "file": "effects/projectiles/frost-wheel.js",
    "nameEn": "Crystal-Toothed Ice Wheel",
    "category": "projectile",
    "schools": [
      "ice"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#a9dfff",
    "defaultDuration": 5
  },
  {
    "id": "arcane-matrix",
    "folder": "area",
    "file": "effects/area/arcane-matrix.js",
    "nameEn": "Floating Rune Matrix",
    "category": "area",
    "schools": [
      "arcane"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#bd9aff",
    "defaultDuration": 5
  },
  {
    "id": "thunder-strike",
    "folder": "explosions",
    "file": "effects/explosions/thunder-strike.js",
    "nameEn": "Vortex Lightning Strike",
    "category": "burst",
    "schools": [
      "storm"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#2878ff",
    "defaultDuration": 2.6
  },
  {
    "id": "radiant-beam",
    "folder": "beams",
    "file": "effects/beams/radiant-beam.js",
    "nameEn": "Solar Halo Beam",
    "category": "beam",
    "schools": [
      "light"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#ffe3a0",
    "defaultDuration": 5
  },
  {
    "id": "binding-curse",
    "folder": "area",
    "file": "effects/area/binding-curse.js",
    "nameEn": "Hooked Binding Sigil",
    "category": "area",
    "schools": [
      "dark"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#ae7be5",
    "defaultDuration": 5
  },
  {
    "id": "thorn-crown",
    "folder": "area",
    "file": "effects/area/thorn-crown.js",
    "nameEn": "Thornvine Blossom Crown",
    "category": "area",
    "schools": [
      "nature"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#88d49a",
    "defaultDuration": 5
  },
  {
    "id": "shadow-glaive",
    "folder": "projectiles",
    "file": "effects/projectiles/shadow-glaive.js",
    "nameEn": "Afterimage Glaive",
    "category": "projectile",
    "schools": [
      "shadow"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#a28bce",
    "defaultDuration": 5
  },
  {
    "id": "tidal-surge",
    "folder": "explosions",
    "file": "effects/explosions/tidal-surge.js",
    "nameEn": "Breaking Tidal Surge",
    "category": "burst",
    "schools": [
      "water"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#66cddd",
    "defaultDuration": 3.2
  },
  {
    "id": "quicksand-seal",
    "folder": "area",
    "file": "effects/area/quicksand-seal.js",
    "nameEn": "Sand-Gathering Sigil",
    "category": "area",
    "schools": [
      "sand"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#dfba7c",
    "defaultDuration": 5
  },
  {
    "id": "astral-convergence",
    "folder": "explosions",
    "file": "effects/explosions/astral-convergence.js",
    "nameEn": "Astral Ring Detonation",
    "category": "burst",
    "schools": [
      "astral"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#c1b8ff",
    "defaultDuration": 3.4
  },
  {
    "id": "spiral-gale",
    "folder": "projectiles",
    "file": "effects/projectiles/spiral-gale.js",
    "nameEn": "Spiraling Wind Spear",
    "category": "projectile",
    "schools": [
      "wind"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#b4e5d5",
    "defaultDuration": 5
  },
  {
    "id": "venom-pool",
    "folder": "area",
    "file": "effects/area/venom-pool.js",
    "nameEn": "Bubbling Venom Sigil",
    "category": "area",
    "schools": [
      "poison"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#acdc6f",
    "defaultDuration": 5
  },
  {
    "id": "magma-fissure",
    "folder": "explosions",
    "file": "effects/explosions/magma-fissure.js",
    "nameEn": "Molten Vein Fissure",
    "category": "burst",
    "schools": [
      "fire"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#ff823e",
    "defaultDuration": 1.8
  },
  {
    "id": "prism-guard",
    "folder": "shields",
    "file": "effects/shields/prism-guard.js",
    "nameEn": "Prismatic Crystal Bulwark",
    "category": "shield",
    "schools": [
      "light"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#73e3ff",
    "defaultDuration": 5
  },
  {
    "id": "prism-parry",
    "folder": "shields",
    "file": "effects/shields/prism-parry.js",
    "nameEn": "Prismatic Crystal Block",
    "category": "shield",
    "schools": [
      "light"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#ffe3a0",
    "defaultDuration": 0.55
  },
  {
    "id": "astral-gate",
    "folder": "portals",
    "file": "effects/portals/astral-gate.js",
    "nameEn": "Gate of Astral Tracery",
    "category": "portal",
    "schools": [
      "astral"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#c1b8ff",
    "defaultDuration": 5
  },
  {
    "id": "soul-siphon",
    "folder": "beams",
    "file": "effects/beams/soul-siphon.js",
    "nameEn": "Dark Energy Siphon",
    "category": "beam",
    "schools": [
      "dark"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#a883e8",
    "defaultDuration": 5
  },
  {
    "id": "revival-bloom",
    "folder": "explosions",
    "file": "effects/explosions/revival-bloom.js",
    "nameEn": "Vitality Blossom",
    "category": "burst",
    "schools": [
      "nature",
      "light"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#ff8fbd",
    "defaultDuration": 2.2
  },
  {
    "id": "frost-lance-rain",
    "folder": "explosions",
    "file": "effects/explosions/frost-lance-rain.js",
    "nameEn": "Falling Frost Spear Array",
    "category": "burst",
    "schools": [
      "ice"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#a9dfff",
    "defaultDuration": 2.4
  },
  {
    "id": "venom-stream",
    "folder": "beams",
    "file": "effects/beams/venom-stream.js",
    "nameEn": "Corrosive Venom Jet",
    "category": "beam",
    "schools": [
      "poison"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#acdc6f",
    "defaultDuration": 5
  },
  {
    "id": "painterly-grass",
    "folder": "environment",
    "file": "effects/environment/painterly-grass.js",
    "nameEn": "Windswept Meadow",
    "category": "environment",
    "schools": [
      "nature"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#829544",
    "defaultDuration": 5
  },
  {
    "id": "dimensional-rend",
    "folder": "area",
    "file": "effects/area/dimensional-rend.js",
    "nameEn": "Rift-Shattering Slashes",
    "category": "area",
    "schools": [
      "astral"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#729dff",
    "defaultDuration": 3.4
  },
  {
    "id": "black-hole",
    "folder": "area",
    "file": "effects/area/black-hole.js",
    "nameEn": "Luminous Vortex Black Hole",
    "category": "area",
    "schools": [
      "astral"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#ffab42",
    "defaultDuration": 6
  },
  {
    "id": "azure-sweep",
    "folder": "area",
    "file": "effects/area/azure-sweep.js",
    "nameEn": "Azure Blade Sweep",
    "category": "area",
    "schools": [
      "arcane"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#2878ff",
    "defaultDuration": 0.85
  },
  {
    "id": "weapon-smear",
    "folder": "area",
    "file": "effects/area/weapon-smear.js",
    "nameEn": "Gleaming Blade Trail",
    "category": "area",
    "schools": [
      "arcane"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": true,
    "defaultColor": "#2878ff",
    "defaultDuration": 4
  },
  {
    "id": "spatial-sweep",
    "folder": "area",
    "file": "effects/area/spatial-sweep.js",
    "nameEn": "Riftblade Sweep",
    "category": "area",
    "schools": [
      "astral"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#e9f5ff",
    "defaultDuration": 0.85
  },
  {
    "id": "spatial-smear",
    "folder": "area",
    "file": "effects/area/spatial-smear.js",
    "nameEn": "Riftblade Trail",
    "category": "area",
    "schools": [
      "astral"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": true,
    "defaultColor": "#e9f5ff",
    "defaultDuration": 4
  },
  {
    "id": "darkchain-detonation",
    "folder": "area",
    "file": "effects/area/darkchain-detonation.js",
    "nameEn": "Darkchain Sigil Rupture",
    "category": "area",
    "schools": [
      "dark"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#8300ff",
    "defaultDuration": 4.5
  },
  {
    "id": "electric-magic-arrow-strike",
    "folder": "projectiles",
    "file": "effects/projectiles/electric-magic-arrow-strike.js",
    "nameEn": "Golden-Bladed Lightning Arrow",
    "category": "projectile",
    "schools": [
      "storm"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#ffd36a",
    "defaultDuration": 5
  },
  {
    "id": "golden-chain-rain",
    "folder": "area",
    "file": "effects/area/golden-chain-rain.js",
    "nameEn": "Golden Chain Rain",
    "category": "area",
    "schools": [
      "light"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#ffd166",
    "defaultDuration": 7.5
  },
  {
    "id": "billowing-airburst",
    "folder": "explosions",
    "file": "effects/explosions/billowing-airburst.js",
    "nameEn": "Billowing Airburst",
    "category": "burst",
    "schools": [
      "fire"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#ff7a24",
    "defaultDuration": 2.4
  },
  {
    "id": "spell-indicator-circle",
    "folder": "area",
    "file": "effects/area/spell-indicator-circle.js",
    "nameEn": "Red Circle Spell Indicator",
    "category": "area",
    "schools": [
      "arcane"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#ff303e",
    "defaultDuration": 2.15
  },
  {
    "id": "spell-indicator-sector",
    "folder": "area",
    "file": "effects/area/spell-indicator-sector.js",
    "nameEn": "Red Sector Spell Indicator",
    "category": "area",
    "schools": [
      "arcane"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#ff303e",
    "defaultDuration": 2.15
  },
  {
    "id": "spell-indicator-rectangle",
    "folder": "area",
    "file": "effects/area/spell-indicator-rectangle.js",
    "nameEn": "Red Rectangle Spell Indicator",
    "category": "area",
    "schools": [
      "arcane"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#ff303e",
    "defaultDuration": 2.15
  },
  {
    "id": "sacred-relic-descent",
    "folder": "area",
    "file": "effects/area/sacred-relic-descent.js",
    "nameEn": "Sacred Relic Descent",
    "category": "area",
    "schools": [
      "light"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#f5cc75",
    "defaultDuration": 13
  },
  {
    "id": "impact-frame",
    "folder": "screen",
    "file": "effects/screen/impact-frame.js",
    "nameEn": "Impact Frame",
    "category": "screen",
    "schools": [],
    "loadLevel": "high",
    "integrationType": "postprocess",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultDuration": 4.5
  },
  {
    "id": "verdant-restoration",
    "folder": "area",
    "file": "effects/area/verdant-restoration.js",
    "nameEn": "Verdant Restoration",
    "category": "area",
    "schools": [
      "nature"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": true,
    "hasAttachWeapon": false,
    "defaultColor": "#83ffbe",
    "defaultDuration": 5
  },
  {
    "id": "aegis-weave",
    "folder": "shields",
    "file": "effects/shields/aegis-weave.js",
    "nameEn": "Aegis Weave",
    "category": "shield",
    "schools": [
      "arcane"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": true,
    "hasAttachWeapon": false,
    "defaultColor": "#68badc",
    "defaultDuration": 5
  },
  {
    "id": "sustained-arc",
    "folder": "beams",
    "file": "effects/beams/sustained-arc.js",
    "nameEn": "Sustained Arc",
    "category": "beam",
    "schools": [
      "storm"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": true,
    "hasAttachWeapon": false,
    "defaultColor": "#a4b6ff",
    "defaultDuration": 5
  },
  {
    "id": "starblade-cataclysm",
    "folder": "beams",
    "file": "effects/beams/starblade-cataclysm.js",
    "nameEn": "Starblade Cataclysm",
    "category": "beam",
    "schools": [
      "light",
      "fire"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#ffd35a",
    "defaultDuration": 21
  },
  {
    "id": "starblade-explosion",
    "folder": "explosions",
    "file": "effects/explosions/starblade-explosion.js",
    "nameEn": "Starfire Explosion",
    "category": "burst",
    "schools": [
      "light",
      "fire"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#ffd35a",
    "defaultDuration": 2.15
  },
  {
    "id": "interactive-ground-fog",
    "folder": "smoke",
    "file": "effects/smoke/interactive-ground-fog.js",
    "nameEn": "Interactive Ground Fog",
    "category": "smoke",
    "schools": [],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": true,
    "hasAttachWeapon": false,
    "defaultDuration": 4.5
  },
  {
    "id": "rolling-fireburst",
    "folder": "explosions",
    "file": "effects/explosions/rolling-fireburst.js",
    "nameEn": "Rolling Flame Burst",
    "category": "burst",
    "schools": [
      "fire",
      "light"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#ff8b20",
    "defaultDuration": 2.15
  },
  {
    "id": "comic-ink-arcs",
    "folder": "explosions",
    "file": "effects/explosions/comic-ink-arcs.js",
    "nameEn": "Comic Ink Arcs",
    "category": "burst",
    "schools": [],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#241D1A",
    "defaultDuration": 1.53
  },
  {
    "id": "ice-lance-study",
    "folder": "projectiles",
    "file": "effects/projectiles/ice-lance-study.js",
    "nameEn": "Ice Lance",
    "category": "projectile",
    "schools": [
      "ice"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": true,
    "hasAttachWeapon": false,
    "defaultColor": "#d4e8ed",
    "defaultDuration": 4.5
  },
  {
    "id": "ice-shield-study",
    "folder": "shields",
    "file": "effects/shields/ice-shield-study.js",
    "nameEn": "Crystal Ice Shield",
    "category": "shield",
    "schools": [
      "ice"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": true,
    "hasAttachWeapon": false,
    "defaultColor": "#d4e8ed",
    "defaultDuration": 4.5
  },
  {
    "id": "ground-freeze-study",
    "folder": "area",
    "file": "effects/area/ground-freeze-study.js",
    "nameEn": "Ground Ice Eruption",
    "category": "area",
    "schools": [
      "ice"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": true,
    "hasAttachWeapon": false,
    "defaultColor": "#d4e8ed",
    "defaultDuration": 4.5
  },
  {
    "id": "anime-flame-shield",
    "folder": "beams",
    "file": "effects/beams/anime-flame-shield.js",
    "nameEn": "Anime Flame Flow",
    "category": "beam",
    "schools": [
      "fire"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": true,
    "hasAttachWeapon": false,
    "defaultColor": "#ff761f",
    "defaultDuration": 6.25
  },
  {
    "id": "ice-pillar-skill",
    "folder": "area",
    "file": "effects/area/ice-pillar-skill.js",
    "nameEn": "Ice Pillar Skill",
    "category": "area",
    "schools": [
      "ice"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#22b8f0",
    "defaultDuration": 3.416666666666667
  },
  {
    "id": "arcane-arrow-rain",
    "folder": "area",
    "file": "effects/area/arcane-arrow-rain.js",
    "nameEn": "Arcane Arrow Rain",
    "category": "area",
    "schools": [
      "arcane"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#9700ff",
    "defaultDuration": 6.5
  },
  {
    "id": "celestial-arrow-rain",
    "folder": "area",
    "file": "effects/area/celestial-arrow-rain.js",
    "nameEn": "Celestial Arrow Rain",
    "category": "area",
    "schools": [
      "light",
      "arcane"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#0ea5e9",
    "defaultDuration": 4.5
  },
  {
    "id": "hellfire-pillar",
    "folder": "area",
    "file": "effects/area/hellfire-pillar.js",
    "nameEn": "Hellfire Pillar",
    "category": "area",
    "schools": [
      "fire"
    ],
    "loadLevel": "unassessed",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultDuration": 4.5
  },
  {
    "id": "energy-sword-wave",
    "folder": "area",
    "file": "effects/area/energy-sword-wave.js",
    "nameEn": "Energy Sword Wave",
    "category": "area",
    "schools": [
      "arcane"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultDuration": 4.5
  },
  {
    "id": "meteor-strike",
    "folder": "area",
    "file": "effects/area/meteor-strike.js",
    "nameEn": "Meteor Strike",
    "category": "area",
    "schools": [
      "fire"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultDuration": 4.5
  },
  {
    "id": "dark-pillar-burst",
    "folder": "area",
    "file": "effects/area/dark-pillar-burst.js",
    "nameEn": "Dark Pillar Burst",
    "category": "area",
    "schools": [
      "dark"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultDuration": 4.5
  },
  {
    "id": "flame-magic-bolt",
    "folder": "projectiles",
    "file": "effects/projectiles/flame-magic-bolt.js",
    "nameEn": "Flame Magic Bolt",
    "category": "projectile",
    "schools": [
      "fire"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultDuration": 4.5
  },
  {
    "id": "lightning-fire-tornado",
    "folder": "area",
    "file": "effects/area/lightning-fire-tornado.js",
    "nameEn": "Lightning Fire Tornado",
    "category": "area",
    "schools": [
      "fire",
      "storm"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#d91644",
    "defaultDuration": 4.5
  },
  {
    "id": "thousand-slashes",
    "folder": "area",
    "file": "effects/area/thousand-slashes.js",
    "nameEn": "Thousand Slashes",
    "category": "area",
    "schools": [
      "arcane"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#ff5514",
    "defaultDuration": 2.5
  },
  {
    "id": "dark-lightning",
    "folder": "area",
    "file": "effects/area/dark-lightning.js",
    "nameEn": "Dark Lightning",
    "category": "area",
    "schools": [
      "dark",
      "storm"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultDuration": 4.5
  },
  {
    "id": "energy-blade-flying-slash",
    "folder": "area",
    "file": "effects/area/energy-blade-flying-slash.js",
    "nameEn": "Azure Blade Barrage",
    "category": "area",
    "schools": [
      "arcane"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#0095ff",
    "defaultDuration": 4.5
  },
  {
    "id": "hyperdimensional-meteor-arrow",
    "folder": "area",
    "file": "effects/area/hyperdimensional-meteor-arrow.js",
    "nameEn": "Hyperdimensional Meteor Arrow",
    "category": "area",
    "schools": [
      "arcane"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultDuration": 4.5
  },
  {
    "id": "doomsday-meteor",
    "folder": "area",
    "file": "effects/area/doomsday-meteor.js",
    "nameEn": "Colossal Doomsday Meteor Impact",
    "category": "area",
    "schools": [
      "fire"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultDuration": 4.5
  },
  {
    "id": "fire-god-sword",
    "folder": "area",
    "file": "effects/area/fire-god-sword.js",
    "nameEn": "Fire God Sword Descent",
    "category": "area",
    "schools": [
      "fire"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultDuration": 4.5
  },
  {
    "id": "dark-gravity-sphere",
    "folder": "area",
    "file": "effects/area/dark-gravity-sphere.js",
    "nameEn": "Dark Gravity Sphere",
    "category": "area",
    "schools": [
      "dark"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultDuration": 4.5
  },
  {
    "id": "dark-annihilation-beam",
    "folder": "beams",
    "file": "effects/beams/dark-annihilation-beam.js",
    "nameEn": "Dark Annihilation Beam",
    "category": "beam",
    "schools": [
      "dark"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#ff0868",
    "defaultDuration": 4.5
  },
  {
    "id": "colorful-big-explosion",
    "folder": "area",
    "file": "effects/area/colorful-big-explosion.js",
    "nameEn": "Rainbow Meteor",
    "category": "area",
    "schools": [
      "fire",
      "arcane"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultDuration": 4.5
  },
  {
    "id": "fireworks-bloom",
    "folder": "explosions",
    "file": "effects/explosions/fireworks-bloom.js",
    "nameEn": "Fireworks Bloom",
    "category": "burst",
    "schools": [
      "fire",
      "light"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#00e5ff",
    "defaultDuration": 4.5
  },
  {
    "id": "thunderstorm",
    "folder": "area",
    "file": "effects/area/thunderstorm.js",
    "nameEn": "Thunderstorm",
    "category": "area",
    "schools": [
      "storm",
      "water"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": true,
    "hasAttachWeapon": false,
    "defaultColor": "#28b8ff",
    "secondaryColor": "#a855f7",
    "defaultDuration": 4.5
  },
  {
    "id": "five-thunder-lances",
    "folder": "area",
    "file": "effects/area/five-thunder-lances.js",
    "nameEn": "Ultimate Thunder Lance Array",
    "category": "area",
    "schools": [
      "storm"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultDuration": 4.5
  },
  {
    "id": "rainbow-black-hole",
    "folder": "area",
    "file": "effects/area/rainbow-black-hole.js",
    "nameEn": "Rainbow Black Hole",
    "category": "area",
    "schools": [
      "astral"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": true,
    "hasAttachWeapon": false,
    "defaultDuration": 4.5
  },
  {
    "id": "watercolor-rose",
    "folder": "area",
    "file": "effects/area/watercolor-rose.js",
    "nameEn": "Watercolor Rose",
    "category": "area",
    "schools": [
      "nature"
    ],
    "loadLevel": "low",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#ed173c",
    "defaultDuration": 4.5
  },
  {
    "id": "stellar-explosion",
    "folder": "explosions",
    "file": "effects/explosions/stellar-explosion.js",
    "nameEn": "Stellar Explosion Magic",
    "category": "burst",
    "schools": [
      "fire",
      "arcane",
      "astral"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": false,
    "hasAttachWeapon": false,
    "defaultColor": "#ff3719",
    "secondaryColor": "#28dfff",
    "defaultDuration": 4.5
  },
  {
    "id": "impact-frame-2",
    "folder": "screen",
    "file": "effects/screen/impact-frame-2.js",
    "nameEn": "Impact Frame 2",
    "category": "screen",
    "schools": [],
    "loadLevel": "high",
    "integrationType": "scene-object",
    "requiredRenderHook": true,
    "hasAttachWeapon": false,
    "defaultColor": "#ffffff",
    "secondaryColor": "#000000",
    "defaultDuration": 4.5
  },
  {
    "id": "rainbow-flame",
    "folder": "area",
    "file": "effects/area/rainbow-flame.js",
    "nameEn": "Rainbow Flame",
    "category": "area",
    "schools": [
      "fire",
      "arcane"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": true,
    "hasAttachWeapon": false,
    "defaultDuration": 8
  },
  {
    "id": "precision-sword-rain",
    "folder": "area",
    "file": "effects/area/precision-sword-rain.js",
    "nameEn": "Precision Sword Rain",
    "category": "area",
    "schools": [
      "arcane",
      "light"
    ],
    "loadLevel": "medium",
    "integrationType": "scene-object",
    "requiredRenderHook": true,
    "hasAttachWeapon": false,
    "defaultColor": "#5ce1ff",
    "secondaryColor": "#ffca3a",
    "defaultDuration": 4.5
  }
];
