# Hall of Fame

Added Dec 5 2026 (CD picked it as the next build; it was on the original main-menu list). Code: `src/game/hall.ts`, `src/ui/HallScreen.tsx`. Values: `src/data/hall.json`. Tests: `tests/hall.test.ts`.

Each career save has its own Hall, opened from the main menu (⭐ HALL OF FAME). It has three tabs.

## Legends

Brass plaques for every inducted dog: its coat, record, fame, titles and prize money, and the season it went in.

**Induction.** A dog goes in when it retires or is rehomed with enough fame. A Pharaoh's Cup winner always goes in.

- **Fame** = 3 per win + 1 per second or third + 15 per championship title + 25 extra per Pharaoh's Cup + 1 per online win.
- **The bar** is 45 fame, for example 10 wins and a title, or 15 wins on their own.
- These values are a first guess (**Proposed**), and the CD can tune them in hall.json.

When a dog is inducted:

- Retiring it shows the podium cutscene with "Inducted into the Hall of Fame" instead of the usual retirement card.
- Barry marks the moment (`hallInduct`).
- Rehomed legends get the same ceremony. Their plaque stays in the Hall.

Dogs that retired before the Hall existed go in automatically when the save loads.

**Legends in waiting:** racing dogs already over the bar, shown on silver plaques so you know who is heading for the Hall.

## Trophy room

One case per championship (Luxor Puppy Cup, Silver Collar, Veterans' Stakes, Palm Valley Derby, Pharaoh's Cup). Each shows how many times your kennel has won it, and which dog won it in which season. A case stays locked until its first win.

## Records

The kennel's totals (starts, wins, titles, prize money, Hall of Famers) and its record book:

- most wins
- most titles
- most fame
- most prize money
- most starts
- best strike rate (10+ starts)
- most online wins
- most litters

## Barry

`hallOpen` (2 lines) plays when you open the Hall, and `hallInduct` (3 lines) plays at an induction. Five clips, about 600 credits. Until they're recorded, he stays quiet at those moments.
