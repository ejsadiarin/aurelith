import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import grey as g
from forge import Suit
import dragon_parts as dp
suit = Suit("horns")
GREY = {p.name: p for p in g.suit.pieces}
for n in ("breast","back","yoke","skull","bevor","brow","gorget","collar","sleeve","vambrace","couter","belt","seat","greave","greave-back","cuisse","cuisse-back","breeches","palm"):
    suit.pieces.append(GREY[n])
dp.shoulder(suit)
dp.skirt(suit)
if __name__ == "__main__":
    for p in suit.pieces: p.size()
    g.main(suit)
