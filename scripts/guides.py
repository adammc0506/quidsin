#!/usr/bin/env python3
"""Writes the search landing pages (guides). Run `python3 scripts/guides.py` after editing GUIDES."""
import datetime, html, json, pathlib, re, subprocess

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = "https://tabandtally.co.uk"
OG = SITE + "/og.png"
e = lambda s: html.escape(s, quote=True)
TODAY = datetime.date.today().isoformat()

def checkouts(lo, hi):
    """Darts checkout routes (double out) from the app's own logic, so the guide and the scorer always agree."""
    js = ("import('./worker/darts.logic.ts').then(m=>{const o={};for(let r=%d;r>=%d;r--)o[r]=m.checkoutRoute(r,true);"
          "console.log(JSON.stringify(o))})" % (hi, lo))
    out = subprocess.run(["node", "--experimental-strip-types", "--no-warnings", "-e", js], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    routes = json.loads(out)
    return [[str(r), " ".join(routes[str(r)]) if routes[str(r)] else "No three-dart finish"] for r in range(hi, lo - 1, -1)]

# slug, tool slug, tool name, button, title, description, h1, intro, sections [(h2, [paragraphs or ("ul",[..]) or ("ol",[..])])], faqs, related guide slugs
GUIDES = [
("secret-santa-generator","santa","Secret Santa","Start a Secret Santa",
 "Secret Santa generator: how to run one online, free | Tab & Tally",
 "Run a Secret Santa online for free. How it works, what budget to set, and how to keep matches secret, even from the organiser. No sign-up or emails.",
 "Secret Santa generator with no sign-up",
 "A good Secret Santa needs three things: a fair draw, matches that stay secret, and a budget everyone agrees on. This free generator does the first two for you, and the tips below help with the third.",
 [("How the Tab & Tally draw works",
   [("ol",["The organiser adds everyone's name and chooses whether people can add a wishlist.","The draw is made once, on the server, as a single loop. Nobody can draw themselves, and nobody gets a mini-loop with one other person.","The organiser shares one link or QR code. Each person taps their own name once and gets a private key.","Only that key shows who you are buying for. The organiser doesn't see the matches either, so they can play too, unless they choose to see the draw when creating it (the group is told)."])]),
  ("Setting the budget and the date",
   ["Agree the amount before the draw, and put it in the group chat with the link. £10 to £20 is common for office and friend groups, and £5 to £10 works well for large groups or families.",
    "Pick a date for the gift swap and a deadline to open the link. Tell people the draw is one-off, so they should check the names first."]),
  ("Wishlists",
   ["If you switch wishlists on, each person can add a few ideas. Only the person buying for you can see them, so you still get a surprise but nobody has to guess sizes or tastes."]),
  ("Couples and families",
   ["When you set up the draw, add pairs to keep apart, such as couples or housemates. Neither person will draw the other. Those pairs are used for the draw only and aren't saved. If the pairs leave no way to draw everyone, you'll be asked to remove one or two and try again."]),
  ("Changing the draw",
   ["Someone dropping out or joining late is normal. The organiser can add a late person, who is slotted in next to someone who hasn't opened their name yet, so people who've looked keep their match. They can also remove or rename someone, or redo the whole draw, optionally keeping pairs apart again. Anyone whose match changes after they looked sees a note on their page."]),
  ("If someone loses their key",
   ["The organiser can free up a mistaken claim so the person can tap their name again. This releases the name only; the organiser still doesn't see the match."])],
 [("Is the Secret Santa generator really free?","Yes. It is free, paid for by adverts, with no sign-up and no email addresses needed."),
  ("Can the organiser see who got who?","Only if they switch that on when creating the draw, and the group is told. Otherwise each person's private key is the only way to see a match."),
  ("Can the organiser change the draw?","Yes. They can add someone late, remove or rename someone, or redo the whole draw. Anyone whose match changes after they looked sees a note on their page."),
  ("Can I redo the draw?","The draw is made once when you create it. If you need a different draw, create a new Secret Santa."),
  ("How long is my Secret Santa kept?","It is deleted automatically after 30 days, or after 3 months if you tick Keep for 3 months."),
  ("Can couples be stopped from drawing each other?","Yes. Add pairs to keep apart when you create the draw. They are used once for the draw and not saved."),
  ("Does it work for remote teams?","Yes. Everyone just needs the link, so it suits teams who are spread across different places.")],
 ["whip-round-for-a-gift","random-team-generator"]),

("sweepstake-generator","sweepstake","Sweepstake","Start a sweepstake",
 "Sweepstake generator: World Cup, Grand National and office draws | Tab & Tally",
 "Free sweepstake generator. Draw teams, horses or numbers to people fairly, share the result, and track who is still in. Ideas for the World Cup, Euros, Grand National and the office.",
 "Sweepstake generator for tournaments, races and the office",
 "A sweepstake is simple until you have to draw it. Paper in a hat takes time and someone always doubts it. Enter the teams, horses or numbers and the people, and the draw is shuffled and dealt in one go, with the whole result visible to everyone.",
 [("How the draw is dealt",
   ["Both lists are shuffled, then items are dealt out in turn. If there are more items than people, a few people simply get one extra, and nobody gets two extra.",
    "The draw happens once and can't be redone, so check the names before you press the button."]),
  ("Ideas for what to draw",
   [("ul",["Tournament teams, such as the World Cup, Euros or Six Nations. Add the teams one per line.","Horses for the Grand National or any race meeting.","Numbered squares for a Super Bowl or darts night.","Drivers, golfers, contestants on a TV show, or anything with a winner."])]),
  ("Getting the numbers to work",
   ["If you can, match the number of people to the number of items. With 32 teams, 8 people get 4 each. With 48 teams, 12 people get 4 each. If it doesn't divide evenly, the page tells you some people will get one more, so you can decide whether that's fair for your group."]),
  ("Running it as it goes",
   ["Share the code so everyone can see who has what. The organiser taps a team once to mark it out and again to mark it as the winner. People can check the page to see who is still in."]),
  ("Money and prizes",
   ["Tab & Tally tracks the draw only. You collect the stakes and pay the prize however you like. If you are collecting for a prize pot, a <a href=\"/whipround/\">whip-round</a> can track who has paid."])],
 [("Is the sweepstake draw fair?","Yes. Both the items and the people are shuffled and the items dealt evenly."),
  ("How many teams or people can I add?","Up to 500 of each, so a big office or a 100-horse draw is fine."),
  ("Can I use it for the Grand National?","Yes. Add the horses one per line and the people who are playing."),
  ("Can people see the draw?","Yes, everyone with the code can see who has which item. Only the organiser can mark items out or as winners."),
  ("Is it free?","Yes, with no sign-up.")],
 ["grand-national-sweepstake","six-nations-sweepstake","pub-quiz-scorer"]),

("pub-quiz-scorer","quiz","Quiz night","Start a quiz",
 "Pub quiz scorer: live leaderboard, round by round | Tab & Tally",
 "Free pub quiz scorer. Enter team scores after each round and share a live leaderboard. Half points, extra rounds and late teams all supported. No sign-up.",
 "Pub quiz scorer with a live leaderboard",
 "Adding up quiz scores on paper gets slow and error-prone around round five. This scorer keeps a running total for every team and shows everyone the leaderboard on their own phone.",
 [("Setting up",
   [("ol",["Add the teams. You can add more later if someone turns up late.","Choose the number of rounds. You can add, rename or remove rounds at any time.","Share the code or QR code so teams can watch the leaderboard."])]),
  ("Scoring a round",
   ["Pick the round, then type each team's score. Half points are fine, and there are quick buttons for +1 and −½. Totals and rankings update straight away for everyone watching.",
    "Made a mistake? Type the new number over the old one, or clear it."]),
  ("Tips for a smoother quiz night",
   [("ul",["Keep a bonus or tiebreaker round at the end and add it as an extra round.","Read out the leaderboard after each round, but hold back the last one for drama.","Let teams swap their answer sheets to mark each other's, then enter the totals yourself.","Share the code on the screen or on a poster so teams can follow along without asking."])]),
  ("Raising money with a quiz",
   ["Running a quiz for a club or charity? <a href=\"https://fundtheteam.net/\">FundTheTeam</a> can help with the fundraising side. Tab & Tally never handles money."])],
 [("Can teams see the scores?","Yes. Everyone with the code sees the leaderboard and a round-by-round grid. Only the quizmaster can change scores."),
  ("Can I use half points?","Yes, scores can be whole or half points."),
  ("How many teams and rounds?","Up to 40 teams and 30 rounds."),
  ("How long is the quiz kept?","It is deleted after 30 days, or 3 months if you choose.")],
 ["league-table-maker","random-team-generator"]),

("killer-pool-rules","killerpool","Killer Pool","Start a game of killer pool",
 "Killer pool rules: pub killer and own-ball killer explained | Tab & Tally",
 "How to play killer pool. Rules for pub killer and own-ball killer, lives, becoming a killer, who pays for the re-rack, the final shot, and a free tracker.",
 "Killer pool rules: pub killer and own-ball killer",
 "Killer is a pool game for a group, where everyone starts with a few lives and tries to be the last one in. House rules vary between pubs, so agree them before the first shot. These are the two most common versions, and both can be set up in the free tracker.",
 [("Pub killer",
   [("ol",["Each player starts with the same number of lives, usually two or three.","Players take turns in a fixed order.","On your turn you must pot any ball. If you do, you stay safe.","If you miss, you lose a life. When your lives are gone, you are out.","The last player left is the winner."])]),
  ("The final shot",
   ["When only one player is left, they usually have to pot a ball to actually win. In the tracker, the Final shot to win option does this. If they miss, everyone is back in with full lives and the game carries on."]),
  ("The black and the re-rack",
   ["A common pub rule is that whoever pots the black covers the cost of the next re-rack. The tracker can show who that is, and an optional re-rack cost beside their name, until you mark it as paid."]),
  ("Own-ball killer",
   ["Each player gets a numbered ball, picked at random or chosen. Variations include having to become a killer first by potting your own ball, losing a life for potting your own ball or scratching, and keeping ball numbers secret until a player is out. The tracker lets you switch each of these on or off."]),
  ("Agree the house rules first",
   ["Decide before you start: how many lives, whether a scratch costs a life, what happens on a foul, and who pays for the next game. Write them in the game setup so nobody argues later."])],
 [("How many lives do you start with?","Two or three is most common. The tracker lets you choose, with two as the default for pub killer."),
  ("How many people can play?","Pub killer supports up to 20 players. Own-ball killer supports up to 15."),
  ("What happens when the last player misses the final shot?","Everyone comes back in with full lives and play continues."),
  ("Who pays for the re-rack?","That depends on your house rules. A common one is that whoever pots the black covers it, and the tracker can follow that rule.")],
 ["random-team-generator","league-table-maker"]),

("league-table-maker","league","League","Start a league",
 "League table maker: fixtures and results for pool, darts and five-a-side | Tab & Tally",
 "Free league table maker. Add the teams, generate fixtures, enter results and the table works itself out. For pool, darts, quizzes and five-a-side leagues.",
 "League table maker with fixtures",
 "Spreadsheets work until someone enters a result wrong and the whole table shifts. This league maker works out the table for you from the results you enter, and everyone can follow it on their phone.",
 [("What it does",
   [("ul",["Works out played, won, drawn, lost, difference and points automatically.","Orders the table by points, then difference, then goals or frames scored, then name.","Lets you set your own points for a win and a draw.","Generates round-robin fixtures, each team playing the others once, or home and away.","Lets you add one-off results that aren't in the fixtures."])]),
  ("Good for",
   ["Pool and darts leagues in the pub, office table football, five-a-side, board game seasons, e-sports and any league where you need a quick table."]),
  ("Running a league",
   ["Add the teams or players and choose the points. Tap Home and away for a double round-robin, or play each other once. Tap a match to enter its score, and share the code so everyone can see the table."]),
  ("Longer seasons",
   ["Leagues are kept for 30 days, or 3 months if you tick Keep for 3 months, with one Keep another month extension. For anything longer, check your plans against that limit."])],
 [("How are tied teams ordered?","By goal or frame difference, then by goals or frames scored, then by name."),
  ("Can I change the points for a win?","Yes, set the points for a win and a draw when you create the league."),
  ("How many teams can I add?","Up to 20, and up to 500 matches."),
  ("Can I fix a wrong score?","Yes. Tap the match and enter the correct result, or clear it.")],
 ["pub-quiz-scorer","killer-pool-rules"]),

("split-bills-with-friends","quidsin","QuidsIn","Split a bill",
 "How to split bills with friends, flatmates and on trips | Tab & Tally",
 "How to split shared expenses without arguments. Keep a running list, see who owes whom, and settle up with the fewest payments. Free, no sign-up.",
 "How to split bills with friends and flatmates",
 "Shared costs get awkward when nobody remembers who paid for what. The simplest fix is to write each expense down as it happens and let a tool do the maths at the end.",
 [("A simple way to do it",
   [("ol",["Create a group and add everyone.","Whenever someone pays, add the expense and say who it covers.","At any point, look at the balances to see who owes whom.","When you're ready, settle up with the fewest payments."])]),
  ("Why the fewest payments",
   ["If A owes B, and B owes C, the simplest answer is often for A to pay C directly. The tool works this out for you, so a weekend away may need only a few transfers, not one for every expense."]),
  ("Splitting unevenly",
   ["Not everyone has the same meal or share of the rent. Choose who each expense covers and split it as it applies, so a person who didn't drink doesn't pay for the wine."]),
  ("Trips, flats and nights out",
   [("ul",["Trips: add costs as you go and settle on the way home.","Flatmates: add rent and bills each month, and settle every few weeks.","Nights out: add the round or the meal and who was there."])]),
  ("Paying each other",
   ["Tab & Tally never holds or moves money. It only tracks who owes what, and you pay each other however you like. Check the figures before you send anything."])],
 [("Is it free?","Yes, with no sign-up."),
  ("Does it handle payments?","No. It records who owes what, and you pay each other directly."),
  ("Do I need an app?","No. It works in your phone's browser, and everyone uses the same code."),
  ("How long are groups kept?","They are deleted after 30 days, or 3 months if you choose.")],
 ["whip-round-for-a-gift","secret-santa-generator"]),

("whip-round-for-a-gift","whipround","Whip-round","Start a whip-round",
 "Whip-round for a gift or leaving do: how to run one online | Tab & Tally",
 "How to run a whip-round for a leaving gift, wedding present or group card. Set a target, share one link and see who has chipped in. We never hold your money.",
 "How to run a whip-round for a gift or leaving do",
 "Collecting money from a group is awkward, especially when you have to chase people. A shared link with a target and a closing date makes it easy for people to join in and easy for you to see where you are.",
 [("Setting it up",
   [("ol",["Name the pot and say what it's for.","Add a suggested amount, a target and a closing date.","Add a short note on how people should pay you.","Share the link or QR code."])]),
  ("Tracking who has paid",
   ["People add their name and amount and tick that they have paid. When the money arrives, you tick Received, and the bar shows how much is pledged and how much you actually hold."]),
  ("Keeping it comfortable",
   ["By default, contributors can't see what others gave, so people can give what they can afford. You can choose to show who gave what if that suits your group."]),
  ("How much to ask for",
   ["Pick a figure most people are happy with, then let people give more. For a leaving gift, £2 to £5 each is common in a big team and £5 to £10 in a small one."]),
  ("Safety",
   ["Tab & Tally never holds your money. The how-to-pay note refuses anything that looks like a bank account or card number, so people can't be tricked into putting account details on the page."])],
 [("Does Tab & Tally take the money?","No. People pay you directly. The page only tracks who has paid."),
  ("Can contributors see each other's amounts?","Not by default. The organiser can choose to show them."),
  ("Is it free?","Yes, with no sign-up."),
  ("Is it good for charity fundraising?","For a team or club that needs proper fundraising, try <a href=\"https://fundtheteam.net/\">FundTheTeam</a>.")],
 ["secret-santa-generator","split-bills-with-friends"]),

("random-team-generator","pickers","Pickers","Open Pickers",
 "Random team generator, name picker, coin flip and dice | Tab & Tally",
 "Free random team generator. Split a list of names into fair teams, pick a name from a hat, shuffle an order or flip a coin. Runs on your phone, saves nothing.",
 "Random team generator and name picker",
 "Picking teams by hand takes time and causes arguments. Type in the names, choose how many teams you want, and Pickers splits everyone up at random in one tap.",
 [("What you can do",
   [("ul",["Split a list of names into teams of a size you choose.","Pick one name at random, like a name from a hat.","Shuffle a list to decide the order, such as who goes first.","Flip a coin or roll dice to settle a decision."])]),
  ("Why people trust it",
   ["Results come from your browser's secure random number generator. Nothing is sent to our servers, so there's nothing to tamper with, and nothing is stored."]),
  ("Good for",
   ["Five-a-side, school and club sessions, pub games, office activities, and anyone who needs a quick, fair decision."]),
  ("When you need more",
   ["For a full competition, make a <a href=\"/league/\">league table</a>. For a game night, use <a href=\"/tally/\">Tally</a> to keep score."])],
 [("Is it really random?","Yes. It uses your browser's secure random number generator."),
  ("Is anything saved?","No. Everything stays on your phone."),
  ("Can I make uneven teams?","If the number of people doesn't divide evenly, some teams will have one more person than others."),
  ("Is it free?","Yes, with no sign-up.")],
 ["league-table-maker","killer-pool-rules"]),

("sign-up-sheet-maker","signup","Sign-up sheet","Make a sign-up sheet",
 "Free online sign-up sheet: five-a-side, rotas and bring-a-dish | Tab & Tally",
 "Make a free online sign-up sheet. Set slots and places, share one link and people add their name. Full slots get a reserve list. Ideas for five-a-side, rotas, volunteers and parties.",
 "Online sign-up sheet with a reserve list",
 "A group chat is a bad sign-up sheet. Names get lost, people say they're in then go quiet, and you end up counting replies. A shared sheet keeps one tidy list everyone can see and change.",
 [("How it works",
   [("ol",["Add the slots. Give each a number of places, or leave it open.","Share the link or QR code in the group chat.","People tick what they're in for and type their name. No app or account.","When a slot is full, extra names go on the reserve list, and move up if someone drops out."])]),
  ("Ideas",
   [("ul",["Weekly five-a-side or walking football: one slot with 10 places, reserves for the rest.","Bring a dish: starters, mains, puddings and drinks as separate slots.","Rotas and volunteers: tea run, car park duty, refreshments at the match.","Club trips and minibus seats, kit washing, line judges, raffle helpers."])]),
  ("Keeping track of who's paid",
   ["Switch on payment tracking when you make the sheet. You'll see a tick box next to each name that only you can see. It is a record only; Tab & Tally never handles money. To collect money for a gift instead, use a <a href=\"/whipround/\">whip-round</a>."]),
  ("Changing your mind",
   ["Each person's phone remembers them, so they can untick a slot or take their name off. The organiser can also add someone who isn't on their phone, or remove a name."])],
 [("Is the sign-up sheet free?","Yes. It is free, with no sign-up or accounts for anyone."),
  ("How many people can sign up?","Up to 300 people and 100 slots per sheet."),
  ("What happens when someone drops out of a full slot?","The first person on the reserve list moves up automatically."),
  ("How long is the sheet kept?","It is deleted after 30 days, or 3 months if you choose that when you make it.")],
 ["how-to-organise-five-a-side","group-date-poll","random-team-generator"]),

("group-date-poll","finddate","Find a date","Find a date",
 "Group date poll: find a date that works for everyone, free | Tab & Tally",
 "Free group date poll, like Doodle with no accounts. Pick a few dates, share one link, everyone says yes, maybe or no, and the best date rises to the top.",
 "Group date poll to find a date that works",
 "Finding a date for a group in a chat goes round in circles. A date poll asks everyone the same question at once, shows the answers side by side and makes the best date obvious.",
 [("How it works",
   [("ol",["Pick a few dates. Add a time or a note such as evening or lunch if it helps.","Share the link. Everyone marks each date yes, maybe or no and adds their name.","The date with the most yeses is marked best so far. Choose it, and everyone can add it to their calendar."])]),
  ("Tips for a quick answer",
   [("ul",["Offer three to six dates. Too many and people skim.","Set a reply-by day in the notes, such as 'answers by Friday'.","Use maybe for 'I could if I moved something'. It breaks ties between dates."])]),
  ("Good for",
   ["Christmas nights out, birthday meals, team socials, reunions, club committee meetings, five-a-side tournaments and family get-togethers."])],
 [("Is it like Doodle?","It does the same job with no accounts or emails, and it's free."),
  ("How is the best date chosen?","Most yes answers first, then most maybes, then the earliest date. The organiser makes the final choice."),
  ("Can I add a date later?","Yes. The organiser can add or remove dates at any time."),
  ("Can people change their answers?","Yes. Their phone remembers them, and they can copy a private link for another device.")],
 ["sign-up-sheet-maker","split-bills-with-friends"]),

("gift-list-maker","giftlist","Gift list","Make a gift list",
 "Gift list maker: a shared wish list so nobody doubles up | Tab & Tally",
 "Make a free shared gift list for birthdays, Christmas or a wedding. People claim gifts so nobody buys the same thing, and claims stay hidden from you so it's still a surprise.",
 "Shared gift list so nobody buys the same present",
 "Two aunts buying the same Lego set is a classic. A shared gift list fixes it: people see what's already taken, and you still don't know who's getting what.",
 [("How it works",
   [("ol",["Add the gifts you'd like. Paste a shop link or add a rough price if it helps.","Share the link with the people buying.","Someone claims a gift and it's marked taken for everyone else.","Your organiser page doesn't show claims, so it stays a surprise. Avoid opening the shared link yourself."])]),
  ("Good for",
   [("ul",["Children's birthdays and Christmas lists for grandparents and aunts.","Weddings and new babies, without a shop's registry.","Secret Santa wishlists for a big family, alongside <a href=\"/santa/\">Secret Santa</a>.","Leaving gifts where several people want to chip in on different things."])]),
  ("Tips",
   ["Add a mix of prices so everyone can find something. Put sizes and colours in the notes at the top. If a few people want to share one big present, a <a href=\"/whipround/\">whip-round</a> can track who's chipped in."])],
 [("Will I see who claimed what?","Not on your organiser page, if you keep the surprise setting on."),
  ("Can two people claim the same gift?","No. Once it's claimed it's taken for everyone else. People can unclaim if they change their mind."),
  ("Do I need an account?","No. Nobody does. You keep your organiser link; everyone else just uses the shared link."),
  ("How long is the list kept?","It is deleted after 30 days, or 3 months if you choose that when you make it.")],
 ["secret-santa-generator","whip-round-for-a-gift"]),

("card-game-score-keeper","tally","Tally","Start a scoreboard",
 "Score keeper for card games, darts and game night, free | Tab & Tally",
 "Free online score keeper for card games, board games, darts and pub games. Add players, tap to add points, and everyone watches the live scores on their phone.",
 "Score keeper for card games and game night",
 "Paper scoresheets get lost and the maths gets argued about. A shared scoreboard keeps a running total for every player and shows it live on everyone's phone.",
 [("How it works",
   [("ol",["Add the players, and choose whether the highest or lowest score wins.","Tap a player to add or take away points. Undo fixes a mistake.","Share the code so everyone can watch the scores live."])]),
  ("Good for",
   [("ul",["Card games such as rummy, crib, hearts, whist and Uno.","Golf, darts and other games where the lowest score wins.","Board game nights, pub games and family quizzes.","Anything with points over several rounds."])]),
  ("Leagues and quizzes",
   ["For a season of matches with a table, use the <a href=\"/league/\">League</a> tool. For a quiz with rounds and teams, use <a href=\"/quiz/\">Quiz night</a>."])],
 [("Can the lowest score win?","Yes. Choose lowest wins for golf, darts or games like hearts."),
  ("Can other people see the scores?","Yes. Share the code and they watch live. Only the scorekeeper can change scores."),
  ("Is it free?","Yes, with no sign-up.")],
 ["pub-quiz-scorer","league-table-maker"]),
("prediction-league","predictions","Predictions","Start a prediction league",
 "Prediction league for friends and the office: free, no betting | Tab & Tally",
 "Run a free score prediction league with friends or colleagues. Add the fixtures, everyone predicts before kick-off, and the table keeps itself. Any competition, no sign-up.",
 "Score prediction league for friends and the office",
 "A prediction league keeps a group chat going all season. Everyone guesses the scores, the table settles the arguments, and nobody has to keep a spreadsheet.",
 [("How it works",
   [("ol",["Pick a competition, such as the Premier League, Championship, Champions League or World Cup, and fixtures are added as they come up. Or add your own fixtures for any sport.","Everyone opens the link, joins with their name and predicts the scores.","Predictions lock at kick-off. Until then, nobody can see anyone else's picks.","Results fill in shortly after full time (or the organiser types them in) and the table updates for everyone."])]),
  ("Scoring",
   ["By default an exact score is worth 3 points and the right result (the right winner, or a draw) is worth 1. You can change both when you set it up. The table is ordered by points, then by exact scores."]),
  ("Ideas",
   [("ul",["Premier League or Championship, round by round all season.","World Cup, Euros or Women's Euros, from the group stage to the final.","Six Nations, the darts or any sport with a score.","A one-off for a big match day in the pub or office."])]),
  ("No betting",
   ["It's points only. Tab & Tally doesn't take entry fees or pay prizes. If your group wants a prize pot, a <a href=\"/whipround/\">whip-round</a> can track who has chipped in, but you handle the money yourselves."])],
 [("Can people see each other's predictions?","Only after a match kicks off. Before that, each person only sees their own."),
  ("Can I change my prediction?","Yes, as many times as you like until kick-off."),
  ("How many people can play?","Up to 200 players and 400 fixtures in one league."),
  ("How long does it last?","Leagues are kept for 30 days, or 3 months, and the organiser can extend once. For a full season, start a new league each quarter or keep it for 3 months.")],
 ["six-nations-sweepstake","sweepstake-generator","league-table-maker"]),

("knockout-bracket-generator","knockout","Knockout","Make a bracket",
 "Knockout bracket generator for pool, darts and FIFA: free | Tab & Tally",
 "Free knockout bracket generator. Add up to 128 players, get a fair draw with byes sorted, tap the winners and share a live bracket. For pool, darts, FIFA and table tennis.",
 "Knockout bracket generator with byes sorted for you",
 "Drawing a knockout on paper is fine until you have 11 players and need to work out the byes. Type the names, and the bracket, byes and next rounds are handled for you.",
 [("How it works",
   [("ol",["Add the players or teams, one per line.","Choose a random draw, or seeds in the order you typed.","Tap the winner of each match, with the score if you like. They move into the next round.","Share the code so everyone can follow the draw on their phone."])]),
  ("Byes explained",
   ["A knockout needs 2, 4, 8, 16, 32, 64 or 128 places. If you have 11 players, the bracket has 16 places and 5 byes. Byes go to the top seeds in the first round only, so nobody gets a free pass later on. With a random draw, the seeds are random too."]),
  ("Good for",
   [("ul",["Pub pool and darts nights.","FIFA, Mario Kart or table tennis at work.","Club cups and end-of-season competitions.","Charity tournaments, with a <a href=\"/sweepstake/\">sweepstake</a> on the side."])]),
  ("Leagues instead",
   ["If everyone should play everyone, use the <a href=\"/league/\">League</a> tool, which makes the fixtures and keeps the table."])],
 [("How many players can a bracket have?","Between 2 and 128."),
  ("Can I change a result?","Yes. Anything later that depended on it is cleared so you can enter it again."),
  ("Can I seed the draw?","Yes. Choose seeded and type the names in order, best first. Seeds 1 and 2 can only meet in the final."),
  ("Is it free?","Yes, with no sign-up.")],
 ["league-table-maker","killer-pool-rules"]),
("darts-scorer","darts","Darts","Start a match",
 "Darts scorer for 501 with checkouts and averages: free | Tab & Tally",
 "Free darts scorer for 501, 301 and 701 on your phone. It works out busts, checkout routes, legs, three-dart averages and 180s, and others can follow the board live.",
 "Darts scorer with checkout routes",
 "Chalking 501 on a board is half the fun until someone gets the subtraction wrong on a 3-dart finish. A phone scorer does the maths, spots the busts and tells you what to aim for.",
 [("How it works",
   [("ol",["Add the players or teams in throwing order, and choose 501, 301 or 701.","Pick first to how many legs, and double out or straight out.","After each visit, tap the total. The quick buttons cover 26, 41, 45, 60, 81, 85, 100, 140 and 180.","On a finish, say how many darts you used. Who throws first moves round each leg."])]),
  ("Busts",
   ["A visit is a bust if it takes a player below zero, leaves 1 with double out, or reaches zero without a double. The score goes back to what it was before the visit and the throw passes on. The scorer works this out, so you just type what was hit."]),
  ("Checkouts",
   ["From 170 down, the board shows a route to aim for, such as T20 T20 Bull for 170 or T20 D20 for 100. Some scores, such as 169, 168, 166, 165, 163, 162 and 159, can't be finished in three darts on a double, so no route shows."]),
  ("Stats",
   [("ul",["Three-dart average: points per dart times three, with busts counted.","Number of 180s and the best checkout.","Legs won, shown as dots when playing first to more than one."])]),
  ("Club nights",
   ["For a whole night of matches, use a <a href=\"/knockout/\">knockout bracket</a> or a <a href=\"/league/\">league table</a> alongside the scorer."])],
 [("Can I fix a mistake?","Yes. Undo removes the last visit, as many times as you need."),
  ("Can other people watch?","Yes. Share the code and they see the scores update live. Only the scorer's link can enter scores."),
  ("Does it do cricket or round the clock?","Not yet. It scores 301, 501 and 701."),
  ("Is it free?","Yes, with no sign-up.")],
 ["darts-checkout-chart","knockout-bracket-generator"]),

("darts-checkout-chart","darts","Darts","Score a match with checkouts",
 "Darts checkout chart: every finish from 170 to 2, double out | Tab & Tally",
 "Free darts checkout chart for every score from 170 down to 2. Three-dart and two-dart finishes, the bogey numbers you can't check out, and why players aim for D16.",
 "Darts checkout chart from 170 down",
 "Every finish from 170 to 2 when you have to end on a double, with the route to aim for. These are the same routes our free <a href=\"/darts/\">darts scorer</a> shows during a match, so you never have to work them out under pressure.",
 [("How to read the chart",
   ["T means treble, D means double and Bull is the inner bull (50). Plain numbers are singles, and 25 is the outer bull. Throw the darts in the order shown. If the first dart misses, the scorer works out a new route from what is left."]),
  ("The bogey numbers",
   ["Seven scores of 170 or less can't be finished in three darts on a double: 169, 168, 166, 165, 163, 162 and 159. If you're on one, score enough to leave a finish for your next visit. 170, the big fish, is the highest checkout there is: T20, T20, Bull."]),
  ("Finishes from 170 to 131",
   [("table",["Score","Route"],checkouts(131,170))]),
  ("Finishes from 130 to 91",
   [("table",["Score","Route"],checkouts(91,130))]),
  ("Finishes from 90 to 41",
   [("table",["Score","Route"],checkouts(41,90))]),
  ("Finishes from 40 to 2",
   [("table",["Score","Route"],checkouts(2,40))]),
  ("Why players love D16 and D20",
   ["D20 is the default because the treble 20 is where you score most of your points. D16 is the other favourite because it splits cleanly when you miss: hit a single 16 and you're left on 16 (D8), then 8 (D4), then 4 (D2). D18 and D12 are good leaves too. The chart prefers routes that leave one of these."]),
  ("Straight out",
   ["Playing straight out (no double needed)? Then any score up to 180 can be finished, apart from the few that three darts can't make at all, such as 179 and 178. The <a href=\"/darts/\">scorer</a> handles both double out and straight out."])],
 [("What is the highest checkout in darts?","170, with treble 20, treble 20 and the bull. It's called the big fish."),
  ("Which scores can't be checked out?","On a double finish, 169, 168, 166, 165, 163, 162 and 159 can't be finished with three darts. Every other score from 170 down to 2 can."),
  ("Why is it called a bogey number?","Because you can't finish from it, so it wastes a visit. Good players avoid leaving one."),
  ("Does the darts scorer show these routes?","Yes. When a player is on a finish, the free <a href=\"/darts/\">darts scorer</a> shows the route to aim for, the same as this chart."),
  ("Is the chart free to use?","Yes. Print it, screenshot it or keep it open on your phone at the oche.")],
 ["darts-scorer","knockout-bracket-generator"]),

("grand-national-sweepstake","sweepstake","Sweepstake","Start a Grand National sweepstake",
 "Grand National sweepstake 2027: how to run one, free draw | Tab & Tally",
 "Run a Grand National sweepstake for 10 April 2027. A fair free draw for up to 34 horses, what to do about non-runners, splitting the prize, and the office sweepstake rules.",
 "Grand National sweepstake for 2027",
 "The Grand National is on Saturday 10 April 2027 at Aintree, with the off at 4pm. It's the UK's biggest office sweepstake. This guide covers when to draw, how to deal the horses fairly, and what to agree before anyone pays.",
 [("When to do the draw",
   ["The festival runs from Thursday 8 to Saturday 10 April 2027. Wait until the final runners are declared, a day or two before the race, so you're drawing real horses. Collect names and stakes earlier in the week, then do the draw once the list is out.",
    "Add the horses one per line and the people taking part. The draw is shuffled and dealt in one go, and everyone with the code can see who has which horse."]),
  ("Matching people to horses",
   ["The race has up to 34 runners. How you split them depends on how many people are in:",
    ("ul",["34 people: one horse each.","17 people: two horses each.","Fewer people, such as 10: everyone gets three or four. The page tells you that some people get one more, so you can decide if that's fair.","More than 34 people: run two sweepstakes, or sell the horses at a fixed price each so some people buy two."])]),
  ("Non-runners",
   ["Horses are sometimes withdrawn after the draw. Agree the rule before anyone pays. Common choices are to refund that person, or to give them a horse nobody drew. Write it in the group chat with the link, so there's no argument at 3:59pm."]),
  ("Splitting the prize",
   ["Decide before the off. A simple split is most of the pot to the winner's owner, with smaller prizes for second and third. Some groups add a small prize for the last horse to finish, because so many don't. Tab & Tally only tracks the draw. To see who has paid in, use a <a href=\"/whipround/\">whip-round</a>.",
    "On the day, the organiser taps a horse once to mark it out and again to mark the winner, so everyone can follow along."]),
  ("Is an office sweepstake legal?",
   ["In Great Britain, the <a href=\"https://www.gamblingcommission.gov.uk/public-and-players/guide/page/types-of-lottery-you-can-run-without-a-licence\" rel=\"noopener\">Gambling Commission</a> says a work lottery, such as an office Grand National sweepstake, can run without a licence. Only colleagues at the same workplace can take part, and nobody can make a profit: the money goes on prizes or a good cause. Residents of the same building can run one on the same basis. Check its guide if your group is spread across sites or working from home."])],
 [("When is the 2027 Grand National?","Saturday 10 April 2027 at Aintree, with the off at 4pm."),
  ("How many horses run in the Grand National?","Up to 34."),
  ("What if my horse doesn't run?","Agree this before the draw. Most groups give a refund or swap in a horse nobody drew."),
  ("Can I redo the draw?","No. It happens once so nobody can accuse the organiser of fiddling it. Check the names before you press the button."),
  ("Does Tab & Tally hold the money?","No. It only does the draw and shows who has which horse. You collect and pay out yourselves."),
  ("Is it free?","Yes, with no sign-up.")],
 ["sweepstake-generator","whip-round-for-a-gift"]),

("six-nations-sweepstake","sweepstake","Sweepstake","Start a Six Nations sweepstake",
 "Six Nations 2027 sweepstake and prediction league ideas | Tab & Tally",
 "Six Nations 2027 runs from 5 February to 13 March. How to run a sweepstake with only six teams, a wooden spoon draw, and a free prediction league for all 15 matches.",
 "Six Nations sweepstake and prediction league for 2027",
 "The 2027 Six Nations starts with Ireland v England on Friday 5 February and finishes on Saturday 13 March, with Ireland v France the last match. Six teams make a sweepstake awkward for a big group, so here are a few ways to make it work, plus a prediction league for the whole tournament.",
 [("A sweepstake with six teams",
   [("ul",["Six people: one team each. Simple, and over by the middle of March.","Twelve people: run two draws, one for the champions and one for the wooden spoon (last place). Everyone has something to cheer, even a heavy defeat.","Three people: two teams each.","Big groups: use a <a href=\"/predictions/\">prediction league</a> instead, so everyone plays every match."])]),
  ("A prediction league for all 15 matches",
   ["There are 15 matches over five rounds. Add them as your own fixtures, with kick-off times, so predictions lock at the right moment. Everyone picks a score for each match, and the table works itself out.",
    "Exact scores are rare in rugby, so the right result matters most. You set the points when you make the league, for example 2 for an exact score and 1 for the right result."]),
  ("How the real table works",
   ["Four points for a win and two for a draw. A team gets a bonus point for scoring four or more tries, and another for losing by seven points or fewer. A team that wins all five matches, a Grand Slam, gets three extra points so it always finishes top."]),
  ("Dates for 2027",
   [("ul",["Round 1: Friday 5 to Saturday 6 February, opening with Ireland v England.","Round 2: 13 to 14 February.","Round 3: 20 to 21 February.","Round 4: Friday 5 to Saturday 6 March.","Round 5: Saturday 13 March, ending with Ireland v France."]),
    "Check kick-off times on the official site before you add them, as broadcasters sometimes move them."])],
 [("When does the 2027 Six Nations start?","Friday 5 February 2027, with Ireland v England. It ends on Saturday 13 March."),
  ("What is the wooden spoon?","The nickname for finishing last in the Six Nations."),
  ("How many matches are there?","15: every team plays the other five once."),
  ("Can I run a sweepstake and a prediction league together?","Yes. They're separate tools, and both are free with no sign-up."),
  ("Is it betting?","No. Predictions are points only. If your sweepstake has stakes, you collect and pay them yourselves.")],
 ["prediction-league","sweepstake-generator"]),

("how-to-organise-five-a-side","signup","Sign-up sheet","Make a five-a-side sign-up",
 "How to organise five-a-side: sign-ups, reserves and paying for the pitch | Tab & Tally",
 "How to organise a weekly five-a-side game without chasing people. One sign-up link with 10 places and a reserve list, splitting the pitch fee, fair teams, and a season-long league.",
 "How to organise five-a-side every week",
 "Running a weekly game is mostly admin: who's in, who's dropped out, who's paid, and who's on which team. Here's a routine that takes a few minutes a week, using free tools that need no app or accounts.",
 [("1. Book the pitch and set the price",
   ["Book a regular slot and work out the cost per person. For example, a £60 pitch split between 10 players is £6 each. Put the price and the time in the sign-up so nobody has to ask."]),
  ("2. Share one sign-up link",
   ["Make a <a href=\"/signup/\">sign-up sheet</a> with one slot for the game and 10 places (12 for six-a-side, 14 for seven-a-side). Post the link in the group chat on the same day each week.",
    "When the 10 places fill, extra names go on a reserve list in the order they joined. If someone drops out, the first reserve moves up automatically, so you don't have to work out who's next."]),
  ("3. Let people drop out themselves",
   ["Each person's phone remembers them, so they can take their own name off. Ask people to do that rather than message you, and the list stays right without you touching it.",
    "To plan a month at once, make one sheet with a slot for each week."]),
  ("4. Keep track of who's paid",
   ["Switch on payment tracking and tick people off as they pay you, on the night or by bank transfer. Only you see the ticks. Tab & Tally never handles the money; it's a record so you know who still owes."]),
  ("5. Pick fair teams",
   ["On the night, put the names into <a href=\"/pickers/\">Pickers</a> and split them into two teams at random. It settles the 'same teams again' argument, and you can reshuffle in one tap. Bring two sets of bibs."]),
  ("Make it a season",
   ["With the same group every week, keep a running <a href=\"/league/\">league table</a>, or run a <a href=\"/knockout/\">knockout</a> on a tournament night. A <a href=\"/predictions/\">prediction league</a> on the Premier League keeps the group chat going between games."])],
 [("How many players do I need for five-a-side?","10, five on each side, including keepers. Most groups add a reserve list of two or three for dropouts."),
  ("Do players need an app or an account?","No. They open the link in their phone's browser and type their name."),
  ("What happens when someone drops out?","The first person on the reserve list moves into their place automatically."),
  ("Can I track who has paid?","Yes. Switch on payment tracking and tick names off. It's a record only and only you see it."),
  ("Is it free?","Yes. All the tools are free, with no sign-up.")],
 ["sign-up-sheet-maker","random-team-generator"])
]
TITLES = {g[0]: g[6] for g in GUIDES}

def render_body(blocks):
    out = []
    for b in blocks:
        if isinstance(b, tuple) and b[0] == "table":
            _, head, rows = b
            th = "".join(f"<th scope=\"col\">{h}</th>" for h in head)
            trs = "".join("<tr>" + "".join((f"<th scope=\"row\">{c}</th>" if i == 0 else f"<td>{c}</td>") for i, c in enumerate(r)) + "</tr>" for r in rows)
            out.append(f'<div class="table-wrap"><table><thead><tr>{th}</tr></thead><tbody>{trs}</tbody></table></div>')
        elif isinstance(b, tuple):
            tag, items = b
            out.append(f"<{tag}>" + "".join(f"<li>{i}</li>" for i in items) + f"</{tag}>")
        else:
            out.append(f"<p>{b}</p>")
    return "\n        ".join(out)

def strip(s): return re.sub(r"<[^>]+>", "", s)

for slug, tool, tname, btn, title, desc, h1, intro, secs, faqs, rel in GUIDES:
    img = f"{SITE}/og/{tool}.png" if (pathlib.Path(__file__).resolve().parent.parent / "public" / "og" / f"{tool}.png").exists() else OG
    url = f"{SITE}/{slug}/"
    ld = [
        {"@context": "https://schema.org", "@type": "Article", "headline": h1, "description": desc, "inLanguage": "en-GB", "url": url,
         "image": img, "author": {"@type": "Organization", "name": "Tab & Tally"}, "publisher": {"@type": "Organization", "name": "Tab & Tally", "url": SITE + "/"},
         "mainEntityOfPage": url, "dateModified": "@@MOD@@", "datePublished": "@@PUB@@"},
        {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": strip(a)}} for q, a in faqs]},
        {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Tab & Tally", "item": SITE + "/"},
            {"@type": "ListItem", "position": 2, "name": tname, "item": f"{SITE}/{tool}/"},
            {"@type": "ListItem", "position": 3, "name": h1, "item": url}]},
    ]
    ldtags = "\n    ".join('<script type="application/ld+json">' + json.dumps(o, ensure_ascii=False, separators=(",", ":")) + "</script>" for o in ld)
    secs_html = "\n\n        ".join(f"<h2>{e(h)}</h2>\n        {render_body(b)}" for h, b in secs)
    faq_html = "\n        ".join(f"<h3>{e(q)}</h3>\n        <p>{a}</p>" for q, a in faqs)
    rel_html = "".join(f'<li><a href="/{r}/">{e(TITLES[r])}</a></li>' for r in rel)
    page = f'''<!doctype html>
<html lang="en-GB">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/svg+xml" href="/tabandtally.svg" />
    <meta name="theme-color" content="#14233a" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <meta name="description" content="{e(desc)}" />
    <title>{e(title)}</title>
    <script type="module" src="/src/hub.ts"></script>
    <link rel="canonical" href="{url}" />
    <meta name="robots" content="index, follow, max-image-preview:large" />
    <meta property="og:type" content="article" />
    <meta property="og:site_name" content="Tab &amp; Tally" />
    <meta property="og:locale" content="en_GB" />
    <meta property="og:url" content="{url}" />
    <meta property="og:title" content="{e(title)}" />
    <meta property="og:description" content="{e(desc)}" />
    <meta property="og:image" content="{img}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="{e(title)}" />
    <meta name="twitter:description" content="{e(desc)}" />
    <meta name="twitter:image" content="{img}" />
    {ldtags}
  </head>
  <body>
    <main class="page">
      <article class="doc">
        <a class="doc-brand" href="/">
          <svg viewBox="0 0 64 40" aria-hidden="true" width="32" height="20">
            <g stroke="currentColor" stroke-width="5" stroke-linecap="round"><path d="M12 4v32M24 4v32M36 4v32M48 4v32" /></g>
            <path d="M5 27 56 13" stroke="#e8a317" stroke-width="5" stroke-linecap="round" />
          </svg>
          Tab &amp; Tally
        </a>

        <h1>{e(h1)}</h1>
        <p>{intro}</p>
        <p><a class="cta" href="/{tool}/">{e(btn)}</a></p>

        {secs_html}

        <h2>Questions</h2>
        {faq_html}

        <p><a class="cta" href="/{tool}/">{e(btn)}</a> <span class="meta">Free, no sign-up.</span></p>

        <h2>More guides</h2>
        <ul>{rel_html}</ul>

        <nav class="doc-nav" aria-label="Site">
          <a href="/">Home</a>
          <a href="/{tool}/">{e(tname)}</a>
          <a href="/about/">About</a>
          <a href="/privacy/">Privacy</a>
          <a href="/contact/">Contact</a>
        </nav>
      </article>
    </main>
  </body>
</html>
'''
    d = ROOT / slug
    d.mkdir(exist_ok=True)
    f = d / "index.html"
    old = f.read_text() if f.exists() else ""
    pub = (re.search(r'"datePublished":"([^"]+)"', old) or [None, TODAY])[1]
    mod = (re.search(r'"dateModified":"([^"]+)"', old) or [None, TODAY])[1]
    norm = lambda t: re.sub(r'"date(Published|Modified)":"[^"]*"', "", t)
    if norm(old) != norm(page): mod = TODAY
    f.write_text(page.replace("@@PUB@@", pub).replace("@@MOD@@", mod))

# vite inputs
v = (ROOT / "vite.config.ts").read_text()
v = re.sub(r"\n        // guides:start.*?// guides:end", "", v, flags=re.S)
block = "\n        // guides:start\n" + "".join(f'        "{g[0]}": resolve(import.meta.dirname, "{g[0]}/index.html"),\n' for g in GUIDES) + "        // guides:end"
v = v.replace('        about: resolve(import.meta.dirname, "about/index.html"),', '        about: resolve(import.meta.dirname, "about/index.html"),' + block, 1)
(ROOT / "vite.config.ts").write_text(v)

# sitemap
m = (ROOT / "public/sitemap.xml").read_text()
known = dict(re.findall(r"<loc>([^<]+)</loc><lastmod>([^<]+)</lastmod>", m))
m = re.sub(r"  <!-- guides:start -->.*?<!-- guides:end -->\n", "", m, flags=re.S)
m = m.replace("</urlset>", "  <!-- guides:start -->\n" + "".join(f"  <url><loc>{SITE}/{g[0]}/</loc><lastmod>{known.get(f'{SITE}/{g[0]}/', TODAY)}</lastmod></url>\n" for g in GUIDES) + "  <!-- guides:end -->\n</urlset>")
(ROOT / "public/sitemap.xml").write_text(m)

# llms.txt
l = (ROOT / "public/llms.txt").read_text()
l = re.sub(r"\n## Guides\n.*?(?=\n## About)", "", l, flags=re.S)
l = l.replace("\n## About", "\n## Guides\n\n" + "".join(f"- [{g[6]}]({SITE}/{g[0]}/): {g[5]}\n" for g in GUIDES) + "\n## About", 1)
(ROOT / "public/llms.txt").write_text(l)
# home page: a list of every guide, so each one is a click from the front page
h = (ROOT / "index.html").read_text()
h = re.sub(r"\n        <!-- guides-home:start -->.*?<!-- guides-home:end -->", "", h, flags=re.S)
items = "".join(f'\n            <li><a href="/{g[0]}/">{e(g[6])}</a></li>' for g in GUIDES)
block = ('\n        <!-- guides-home:start -->\n        <section class="guides" aria-labelledby="guides-h">\n          <h2 id="guides-h">Guides and how-tos</h2>\n          <ul>'
         + items + '\n          </ul>\n        </section>\n        <!-- guides-home:end -->')
h = h.replace('\n        <footer class="total">', block + '\n\n        <footer class="total">', 1)
(ROOT / "index.html").write_text(h)
print(len(GUIDES), "guides written")
