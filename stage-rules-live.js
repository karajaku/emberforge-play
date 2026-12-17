/* BC1 public switch (2026-12-09, user: "새 방식을 켜서 출시까지").
   The stage rules (map version 13: the endless regular pack, the stage boss pressed from the gauge, no defeat, no food)
   live in balance revision 7, which stays a draft in web/map-balance.js so the Node tests keep reading the published
   path they were written for and enter the stage rules only through their own switch (the boss-loop measuring tool).
   The game page loads this file right after hunting-map.js and enters revision 7: every new map is a version 13 map,
   and the first journey keeps its version 12 maps on the same numbers as revision 6.
   Turning the rules off again is removing this one script line from index.html. */
HuntingMap.allowDraftBalance(true);
HuntingMap.enterDraftRevision(true, {quickOpening:true});
