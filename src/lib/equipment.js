// The equipment values in the exercise library and how they read.
export const EQUIPMENT = [
  ['barbell', 'Barbell'], ['dumbbell', 'Dumbbell'], ['cable', 'Cable'], ['machine', 'Machine'],
  ['bodyweight', 'Bodyweight'], ['band', 'Band'], ['kettlebell', 'Kettlebell'], ['trx', 'TRX'],
  ['sled', 'Sled'], ['landmine', 'Landmine'], ['trap_bar', 'Trap bar'], ['functional', 'Functional'], ['plate', 'Plate'],
  ['medicine_ball', 'Medicine ball'], ['stability_ball', 'Stability ball'], ['bosu', 'BOSU'], ['balance_board', 'Balance board'],
  ['slider', 'Sliders'], ['sandbag', 'Sandbag'], ['battle_rope', 'Battle rope'], ['foam_roller', 'Foam roller or ball'],
]

// The kinds of exercise (exercises.category) and how they read.
export const CATEGORIES = [
  ['strength', 'Strength'], ['bodyweight', 'Bodyweight'], ['accessory', 'Accessory'], ['power', 'Power'],
  ['cardio', 'Cardio'], ['warmup', 'Warm-up'], ['cooldown', 'Cool-down'], ['mobility', 'Mobility'],
  ['yoga', 'Yoga'], ['pilates', 'Pilates'],
]
const LABEL = Object.fromEntries(EQUIPMENT)
export const equipmentLabel = (v) => LABEL[v] ?? ''
