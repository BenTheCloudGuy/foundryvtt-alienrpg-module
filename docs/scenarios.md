# Scenario containers

Pregens were read from the adventure compendiums installed in the local dev server (folders named "... PC's"). Core Rulebook "HLD PC's" and all NPC folders are excluded. Each scenario file is `scenarios/<containerName>.json`.

| Container | Content modules | Pregens (actor -> user) |
| --- | --- | --- |
| `foundry-alienrpg-cotg` | Core Rulebook, Starter Set, Building Better Worlds | John J. Wilson -> JOHN.WILSON; Kayla Rye -> KAYLA_RYE; Leah Davis -> LEAH_DAVIS; Lyron Cham -> LYRON_CHAN; Vanessa Miller -> VANESSA_MILLER |
| `foundry-alienrpg-dow` | Core Rulebook, Destroyer of Worlds, Building Better Worlds | Dante, Private First Class -> DANTE; Hammer, Private -> HAMMER; Iona, Sergeant -> IONA; Mason, Gunnery Sergant -> MASON; Silva, Captain -> SILVA; Zmijewski, Private First Class -> ZMIJEWSKI |
| `foundry-alienrpg-hod` | Core Rulebook, Heart of Darkness, Building Better Worlds | Captain Aloÿsia Lugar III -> LUGAR; Colonel-Doctor Sezja Drabikowski -> DRABIKOWSKI; Doctor Tetsu Ejiri -> EJIRI; Prof. Birger Hedenström, Phd. -> HEDENSTROM; Prof. Héctor Navarre, Phd. -> NAVARRE; Sergeant Noor Sajaad -> SAJAAD |
| `foundry-alienrpg-hld` | Core Rulebook, Building Better Worlds | Hannah Singleton -> SINGLETON; Holroyd -> HOLROYD; Janice Macwhirr -> MACWHIRR; Morgan Hirsch -> HIRSCH; Sonny Sigg -> SIGG |
| `foundry-alienrpg-ns` | Core Rulebook, Building Better Worlds | none (the Core pack ships only Novgorod's NPCs) |

Every container also gets `GameMaster`, `GameVTT` and `TabletVTT`. No account has a password.

Notes:
- The Core Rulebook adventure also holds Hope's Last Day and Novgorod Station. Each container's `removeFolders` deletes the other scenarios' Actor, Scene and Journal folders on the first GM load (Items stay).
- The five Chariot of the Gods pregens are the Starter Set's "CotG PC's"; they match the crew the module ships in `compendium-src`, so `importModuleCrew` is `false` and the Starter Set copy is used.
- "Gunnery Sergant" is spelled that way in the Destroyer of Worlds compendium and is matched exactly.
- Building Better Worlds' adventure pack holds no actors, so it adds none.
