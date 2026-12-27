// What the solo CPU guesser knows: for each Password deck word, words a person
// might type to clue it. Every entry must be a legal clue for its word
// (validateClue), or the CPU could never hear it.
const ASSOCIATIONS = `
apple: fruit red orchard juice pie tree core cider
banana: fruit yellow monkey peel bunch split tropical potassium
orange: fruit citrus juice peel colour vitamin tangerine
lemon: sour yellow citrus zest tart juice
cherry: fruit red pit stem blossom pie sundae
grape: vine wine bunch purple raisin vineyard fruit
strawberry: red fruit seeds jam summer shortcake
pineapple: tropical spiky hawaii fruit yellow crown
watermelon: summer seeds pink juicy green
peach: fuzzy fruit pit georgia cobbler nectar
pear: fruit green shape juicy orchard
coconut: tropical palm milk shell island hairy
carrot: orange vegetable rabbit root crunchy snowman
bread: loaf toast bakery slice dough crust wheat butter
cheese: dairy cheddar mouse yellow swiss mozzarella milk
pizza: italian slice pepperoni crust cheese delivery oven
cookie: biscuit chips sweet baked jar monster milk
sandwich: bread lunch ham filling sub deli slices
pancake: syrup flat breakfast batter flip stack
cake: birthday frosting sweet candles icing dessert
candy: sweet sugar halloween lollipop treat wrapper
honey: bee sweet sticky hive golden bear
soup: bowl broth spoon hot stew noodles ladle
egg: yolk shell chicken omelette breakfast white hatch
milk: dairy cow white drink calcium glass
juice: drink fruit squeeze orange liquid glass
popcorn: movie kernels cinema butter snack
cereal: breakfast bowl milk flakes oats crunchy
chair: seat sit furniture legs wooden
table: desk furniture dinner legs surface wood
bed: sleep mattress pillow night rest
sofa: couch seat lounge cushions furniture living
lamp: light bulb shade desk bright switch
door: knob open entrance handle close exit hinge
window: glass pane view frame curtain open
pillow: head soft sleep bed cushion feathers
blanket: warm cover bed quilt cozy sleep
carpet: floor rug soft magic fibres
mirror: reflect glass look reflection image face
clock: time hands tick hour alarm wall
towel: dry bath shower beach cloth wipe
soap: wash bubbles clean bar lather hands
toothbrush: teeth bristles dentist mouth clean
spoon: soup utensil stir cutlery scoop
fork: utensil prongs eat cutlery road
knife: cut sharp blade utensil cutlery slice
plate: dish dinner food round serve china
bowl: soup cereal dish round salad
cup: drink mug tea coffee glass handle
bottle: water cap drink glass plastic cork
oven: bake heat stove cook roast kitchen
fridge: cold food refrigerator kitchen chill milk
bucket: pail water mop handle carry
basket: wicker picnic carry woven eggs hoop
bathtub: soak wash water bubbles
house: home building roof family door live
school: class teacher students learn lessons pupils
garden: plants flowers soil grow yard vegetables
castle: king fort tower stone moat knight
bridge: river cross span road arch
village: small town rural hamlet cottages
farm: animals crops tractor barn field rural
barn: farm hay red horses stable cows
tent: camping canvas sleep pegs outdoors circus
beach: sand sea shore waves summer coast
island: sea surrounded tropical palm remote
forest: trees woods green wild leaves
desert: sand dry cactus camel hot dunes sahara
mountain: peak climb high hill everest summit rock
river: water flow stream banks boat nile
ocean: sea water salt waves deep blue
lake: water pond swim calm boat fishing
cloud: sky rain white fluffy weather
sun: hot bright yellow sky day light star
moon: night sky crescent lunar craters tide
star: sky night twinkle shine famous
rainbow: colours arc sky spectrum
thunder: storm loud rumble lightning boom noise
tree: wood leaves trunk branches bark oak
flower: petal bloom rose smell vase garden
leaf: tree green autumn plant foliage branch
grass: green lawn mow field blades
sand: beach desert grains castle dunes
water: drink liquid wet swim rain thirst
snow: white cold winter flakes ski frozen
dog: pet bark tail bone leash woof
cat: pet meow whiskers purr feline
horse: ride saddle gallop mane pony stable
cow: milk moo farm beef cattle
pig: pink oink farm mud bacon snout
sheep: wool lamb baa flock shepherd
goat: horns beard farm kid milk climb
chicken: hen egg farm poultry rooster cluck
duck: quack pond bird bill feathers swim
frog: jump green toad pond ribbit croak
fish: swim water gills fins scales aquarium
bird: fly wings feathers nest beak tweet
owl: night hoot wise bird eyes
bee: honey sting hive buzz pollen insect
butterfly: wings insect colourful cocoon flutter caterpillar
mouse: cheese small rodent squeak computer
rabbit: bunny ears hop carrot fluffy
kitten: baby cat small fluffy meow cute
puppy: baby dog young cute playful
lion: king mane roar jungle pride africa
tiger: stripes orange cat jungle roar
elephant: trunk tusks big grey ivory
monkey: banana climb ape swing tail jungle
giraffe: neck tall spots africa long
zebra: stripes africa horse crossing
bear: honey grizzly teddy cave hibernate fur
penguin: antarctic bird ice tuxedo waddle
dolphin: sea smart flipper mammal jump
whale: huge ocean mammal blow blue
shark: fin teeth ocean jaws predator
snake: slither hiss reptile venom python
turtle: shell slow reptile tortoise
fox: sly red cunning tail wild
deer: antlers fawn forest stag hunt
squirrel: nuts acorn tail tree bushy
spider: web legs eight insect arachnid
car: drive wheels engine vehicle road auto
bus: passengers stop public driver transport school
truck: lorry cargo big haul delivery vehicle
train: railway station track carriage engine rail
boat: water sail float ship row
airplane: fly wings pilot sky airport jet flight
rocket: space launch fast moon nasa blast
bicycle: pedal wheels ride bike chain
tractor: farm plough field farmer vehicle
helicopter: fly rotor chopper blades hover
book: read pages library story cover novel
pencil: write eraser wood sharp lead draw
crayon: colour wax draw kids
paper: write sheet white print tree fold
scissors: cut blades snip sharp haircut
backpack: bag school carry straps hiking rucksack
ticket: entry cinema pass stub concert admission
wallet: money purse cards cash leather pocket
key: lock open door car unlock
umbrella: rain dry open shade parasol
balloon: air party float helium pop inflate
kite: fly string wind sky tail
ball: round bounce throw kick game sphere
doll: toy barbie girl play puppet
drum: beat music sticks percussion band
guitar: strings music instrument band chords strum
piano: keys music instrument keyboard grand
bell: ring ding chime church sound
whistle: blow referee sound sharp tune
hat: head cap wear brim
sock: foot feet wear pair wool stocking
shoe: foot wear laces sole sneaker
boot: winter leather wellington kick
glove: hand fingers warm mitten wear
scarf: neck warm winter wool wrap
jacket: coat wear zip warm clothing
dress: gown wear skirt girl frock
shirt: collar wear buttons sleeves top clothing
button: press shirt click sew push
pocket: pants jeans keep pouch coins
ring: finger wedding jewellery diamond gold circle
crown: king queen head royal jewels
phone: call mobile ring text dial
camera: photo lens picture flash snapshot film
computer: screen keyboard laptop internet software mouse
television: screen watch channels show remote
robot: machine android metal artificial droid
radio: music station listen broadcast antenna
hammer: nail tool hit pound carpenter
candle: wax wick flame light birthday
ladder: climb steps rungs height
puzzle: pieces jigsaw solve brain game
flag: country banner pole wave nation
map: directions atlas geography route location treasure
helmet: head protect safety bike motorcycle
present: gift wrapped birthday christmas surprise
hand: fingers palm wave arm hold
foot: toes leg walk ankle
nose: smell face sneeze breathe nostril
ear: hear listen head lobe sound
eye: see look vision blink face sight
hair: head brush cut long curls
tooth: mouth dentist bite chew white
finger: hand thumb point ring nail
elbow: arm bend joint bone
knee: leg bend joint cap kneel
snowman: winter carrot frosty cold melt
pirate: ship treasure parrot patch captain sea
king: crown royal throne ruler monarch queen
queen: crown royal king throne monarch
baby: infant crib diaper small newborn cry
clown: circus funny nose makeup jester
summer: hot sun season holiday beach june
winter: cold snow season december freeze
sunset: evening dusk sky orange horizon
birthday: cake party candles age present
soccer: goal ball kick football pitch
swing: playground sway seat rope park
slide: playground slip park down
doctor: hospital patient medicine physician nurse health
nurse: hospital patient care doctor uniform
dentist: teeth drill cavity mouth tooth
teacher: school class lessons students educate
farmer: crops field tractor harvest
pilot: fly plane cockpit airline captain
chef: cook kitchen food restaurant hat
baker: bread cakes oven dough pastry
plumber: pipes water leak sink drain
mechanic: car repair garage engine fix tools
scientist: lab research experiment einstein
artist: paint draw canvas creative
author: writer book novel story
singer: voice song music vocals microphone
dancer: ballet moves music rhythm
magician: tricks wand rabbit hat illusion
detective: clues mystery investigate crime sherlock
astronaut: space moon nasa rocket suit
firefighter: hose truck rescue flames
lifeguard: pool beach swim rescue save
librarian: books quiet shelves
captain: ship leader boss team sail
soldier: army war military uniform
police: cop officer law arrest crime badge
cowboy: horse hat ranch western lasso
knight: armour sword castle horse chess
wizard: magic wand spell sorcerer potter
prince: royal king son charming
mermaid: sea tail fish ariel half
dragon: fire wings scales myth breathe
unicorn: horn horse magical rainbow myth
ghost: spooky spirit boo haunted dead white
vampire: blood fangs dracula bite bat night
monster: scary beast creature frankenstein
fairy: wings magic tale pixie wand
uncle: relative aunt brother family nephew
grandma: granny old family nana
neighbor: next house nearby fence street
friend: buddy pal companion mate
airport: planes flight terminal runway travel
hospital: doctor nurse sick patients ward medical
library: books quiet borrow read shelves
museum: exhibits history art artifacts gallery
market: stalls buy sell shop vendors
office: work desk business job boss
station: train railway stop platform police
restaurant: eat food waiter menu dine
bakery: bread cakes pastry oven shop
stadium: sports crowd seats arena match
playground: swing slide children park
zoo: animals cages visit lion
hotel: room stay guest reception
palace: royal king queen mansion grand
pyramid: egypt pharaoh triangle desert tomb
igloo: ice eskimo snow dome house
cabin: wood lodge hut forest log
garage: car park tools mechanic shed
attic: roof storage upstairs loft dusty
basement: cellar underground downstairs below
balcony: outside railing apartment view terrace
chimney: smoke roof santa fireplace brick
elevator: lift floors building button
jungle: trees wild tropical vines monkeys
volcano: lava eruption mountain magma ash
waterfall: cascade niagara cliff river
cave: dark bats rock underground bear
lighthouse: beacon coast ships tower
kitchen: cook food oven sink room
closet: clothes wardrobe cupboard hangers
theater: stage play actors movie drama show
dinner: supper evening meal food eat
breakfast: morning meal eggs cereal toast
holiday: vacation break festive trip christmas
festival: celebration music event fair
picnic: basket park blanket outdoors lunch
parade: march floats street band procession
wedding: bride groom marriage ring ceremony
vacation: holiday trip travel break beach
circus: clown tent acrobat show lion
camping: tent fire outdoors forest hiking
fishing: rod bait hook lake catch
tennis: racket ball net court serve
basketball: hoop dunk court nba
baseball: bat pitcher homerun glove diamond
football: goal team kick pitch
golf: club hole course putt green
hockey: stick puck ice skates goal
bowling: pins strike alley ball lane
surfing: waves board beach ocean ride
karate: kick belt martial chop dojo
marathon: run race long miles endurance
trophy: winner cup award prize
medal: gold silver award olympics ribbon
referee: whistle umpire game rules card
skateboard: wheels deck ride ramp tricks
battery: power charge energy cell volts
needle: sew thread sharp stitch injection
envelope: letter mail seal stamp post
calendar: dates months days year schedule
magnet: attract metal iron pole fridge
flashlight: torch beam dark battery
keyboard: keys type computer piano
headphones: music ears listen earphones audio
microphone: sing voice speak record
stapler: paper office clip
sticker: label decal adhesive
eraser: rubber remove pencil mistake wipe
notebook: write pages school notes journal
stamp: letter post mail envelope collect
suitcase: luggage travel pack baggage trip
passport: travel border visa identity country
glasses: eyes see spectacles lenses vision
diamond: gem jewel ring expensive sparkle
necklace: jewellery chain pendant beads
bracelet: wrist jewellery band bangle
sunglasses: shades eyes dark summer
toothpaste: teeth tube brush mint clean
shampoo: hair wash bottle lather shower
sponge: absorb wash clean porous dishes
broom: sweep witch floor dust brush
vacuum: hoover clean dust suction floor
shovel: dig spade snow dirt tool
wheelbarrow: garden push cart soil
picture: photo image frame painting draw
letter: mail write envelope alphabet post
recipe: cook ingredients instructions dish
spaghetti: pasta italian noodles sauce meatballs
hamburger: beef bun patty fries
pretzel: salty twisted knot snack german
sushi: japan fish rice raw roll
taco: mexican shell tortilla beef salsa
waffle: syrup grid breakfast iron belgian
muffin: cupcake blueberry baked breakfast
donut: hole glazed sweet fried sprinkles
cupcake: frosting small sweet baked sprinkles
chocolate: cocoa sweet brown bar candy
vanilla: flavour cream bean white plain
cinnamon: spice brown roll sweet bark
broccoli: green vegetable florets trees healthy
potato: fries chips mash vegetable spud
onion: cry layers vegetable peel rings
garlic: clove vampire smell spice bulb
mushroom: fungus toadstool cap pizza
avocado: guacamole green pit toast
peanut: butter shell salty elephant
pickle: cucumber sour jar vinegar dill
noodle: ramen pasta soup chinese
pepper: spice salt spicy black chilli
tomato: red ketchup sauce salad vegetable
lettuce: salad green leaf crunchy vegetable
kangaroo: pouch australia hop joey jump
koala: australia eucalyptus bear cute marsupial
octopus: tentacles eight ink sea arms
jellyfish: sting sea tentacles transparent
crab: claws shell pincers beach sideways
lobster: claws red seafood shell
flamingo: pink bird leg tall
peacock: feathers colourful bird tail proud
parrot: talk bird pirate colourful mimic
hedgehog: spikes prickly spines small sonic
raccoon: mask bandit trash stripes
camel: hump desert sand ride
gorilla: ape big kong strong
panda: bamboo china black white bear
cheetah: fast spots cat speed africa
crocodile: jaws reptile teeth swamp alligator
lizard: reptile gecko scales tail
snail: slow shell slime garden
caterpillar: butterfly crawl larva leaves cocoon
ladybug: red spots beetle insect
mosquito: bite itch buzz insect blood
wolf: howl pack moon wild
moose: antlers canada elk big
walrus: tusks arctic whiskers blubber
swan: white bird graceful neck lake
pigeon: bird city dove coo
dinosaur: extinct fossil jurassic reptile rex
eagle: bird soar talons bald america
submarine: underwater navy periscope yellow dive
ambulance: emergency siren hospital paramedic
motorcycle: bike engine ride harley
scooter: ride kick two wheels moped
subway: metro underground train tube
sailboat: wind mast yacht water
canoe: paddle river boat kayak
taxi: cab fare driver yellow ride
tornado: twister wind funnel storm spin
hurricane: storm wind cyclone coast typhoon
earthquake: shake ground tremor fault
blizzard: snow storm wind cold winter
iceberg: titanic float frozen tip
lightning: bolt storm flash thunder strike
violin: bow strings fiddle orchestra
trumpet: brass blow horn jazz
harp: strings angel pluck music
flute: blow wind music pipe
pumpkin: halloween orange lantern squash pie
costume: dress halloween outfit disguise
mask: face hide disguise cover halloween
treasure: gold chest pirate map buried
sweater: jumper wool warm knit pullover
pajamas: sleep night bed clothes
sandal: foot summer strap shoe
slipper: indoor foot cozy cinderella home
apron: cooking kitchen chef tie cover
uniform: school work outfit army same
galaxy: stars space milky universe
comet: tail space ice sky halley
meteor: shooting rock space fall crater
eclipse: sun moon shadow solar lunar
satellite: orbit space signal dish
gravity: fall force newton weight pull
oxygen: air breathe gas element
telescope: stars lens astronomy see far
microscope: tiny lens cells lab magnify
thermometer: temperature fever degrees heat mercury
calculator: math numbers add sums
laboratory: science experiment research chemicals
experiment: test science lab trial
fossil: bones ancient rock dinosaur
skeleton: bones skull body halloween
compass: north direction needle navigate
electricity: power current wire volts energy
invention: create idea new discovery
spaceship: ufo rocket alien shuttle
alien: space ufo martian green
universe: cosmos space everything galaxies
orbit: planet circle revolve space
glacier: ice slow frozen melt
geyser: spring eruption steam hot yellowstone
oasis: desert water palm refuge
peninsula: land water coast surrounded
continent: africa asia europe land
equator: line middle earth hot latitude
horizon: sky distance line sunset
avalanche: snow slide mountain ski
swamp: marsh bog mud alligator
lagoon: water blue shallow tropical
coral: reef sea pink ocean
canyon: grand gorge valley cliff
sunrise: dawn morning sky east
twilight: dusk evening vampire
midnight: twelve late cinderella
echo: sound repeat cave voice
shadow: dark shade silhouette follow
reflection: mirror image water glass
fingerprint: unique identity police clue
footprint: step track sand shoe mark
fortress: castle walls defence stronghold
dungeon: prison underground castle chains
throne: king seat royal chair
potion: magic bottle witch brew spell
goblin: green creature ugly elf
troll: bridge ugly internet creature
werewolf: moon howl bite
mummy: egypt bandages tomb pharaoh
scarecrow: crows straw field farm
shipwreck: sunken titanic sea
seashell: beach ocean conch
starfish: sea arms five beach
seaweed: ocean plant algae green kelp
pearl: oyster white necklace gem
anchor: ship heavy boat chain
emerald: green gem jewel
ruby: red gem jewel
sapphire: blue gem jewel
marble: stone ball statue floor
crystal: clear glass quartz sparkle
silver: metal grey second shiny
statue: sculpture liberty stone figure
monument: memorial landmark history stone
gallery: art paintings exhibit museum
sculpture: statue art carve clay
portrait: painting face picture frame
orchestra: music conductor symphony instruments
opera: singing soprano theatre aria
ballet: dance tutu pointe swan
saxophone: jazz brass blow reed
accordion: squeeze bellows polka keys
xylophone: bars mallets wooden notes
poetry: poem rhyme verse words
novel: book story fiction author
alphabet: letters abc order language
riddle: puzzle question answer brain
maze: labyrinth lost paths puzzle exit
university: college degree campus study
graduation: cap gown degree ceremony
diploma: certificate degree school paper
homework: school assignment study evening
exam: test study grade paper
classroom: school desks teacher lesson
chalkboard: blackboard write school
chemistry: elements lab reaction atoms
biology: life cells science nature
history: past dates ancient war
geography: maps countries earth capitals
souvenir: gift memory trip keepsake
postcard: mail holiday picture send
luggage: bags suitcase travel airport
expedition: journey explore trek adventure
explorer: discover adventure travel columbus
hourglass: sand time timer
lantern: light lamp candle paper
parachute: jump plane skydive fall
skyscraper: tall building city tower
windmill: blades holland grind
chandelier: ceiling lights crystal hanging
trampoline: bounce jump springs
escalator: stairs moving mall steps
binoculars: see far birds lenses
blueprint: plan design architect drawing
hammock: swing relax trees nap
tuxedo: suit formal bowtie groom
jigsaw: puzzle pieces
domino: tiles dots effect fall pizza
chess: board king checkmate pawn game
origami: paper fold japan crane
karaoke: sing lyrics microphone bar
yoga: stretch pose meditate mat
bandage: wound cut wrap injury plaster
wheelchair: disabled sit mobility
thermos: flask hot drink coffee
tambourine: shake jingle percussion music
kaleidoscope: colours patterns tube mirrors
secret: hidden whisper private confidential
dream: sleep night wish imagine
nightmare: scary dream bad sleep
memory: remember brain past recall
silence: quiet hush still mute
laughter: funny joke giggle happy
applause: clap cheer audience ovation
gossip: rumour talk whisper news
victory: win triumph success battle
champion: winner best title sports
hero: brave save superman rescue
villain: bad evil enemy baddie
adventure: journey exciting explore quest
journey: trip travel road voyage
mystery: unknown detective clue puzzle
surprise: unexpected party shock gift
freedom: liberty independence
danger: risk warning hazard unsafe
energy: power battery force fuel
balance: scale steady equal tightrope
`

export const PASSWORD_ASSOCIATIONS = new Map(
  ASSOCIATIONS.trim().split('\n').map(line => {
    const [word, clues] = line.split(': ')
    return [word, clues.split(' ')]
  }),
)
