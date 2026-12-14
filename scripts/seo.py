#!/usr/bin/env python3
"""Writes SEO tags, structured data and crawlable starter content into each page.
Run `python3 scripts/seo.py` after changing TOOLS. Safe to re-run: it replaces its own blocks."""
import html, json, re, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = "https://tabandtally.co.uk"
OG = f"{SITE}/og.png"

# slug, name, title, description, h1, intro, steps, faqs, category
TOOLS = [
 ("quidsin","QuidsIn","QuidsIn: free bill splitter for groups | Tab & Tally",
  "Free bill splitter for groups. Add expenses, see who owes who and settle up with the fewest payments. One shareable code, no sign-up.",
  "Split bills with friends, flatmates and trips",
  "QuidsIn tracks shared expenses and works out who owes whom, using the fewest payments to settle up. Share one code and everyone sees the same balances. It only records who owes what and never holds or moves money.",
  ["Create a group and add the people.","Add each expense and who it was split between.","Share the code. Everyone sees the balances and the simplest way to settle up."],
  [("Is QuidsIn free?","Yes. It is free, paid for by adverts, with no sign-up and no daily limits."),
   ("Does QuidsIn handle payments?","No. It only records who owes what. You pay each other however you like."),
   ("How long are groups kept?","Groups are deleted after 30 days, or 3 months if you choose that when you create one.")],
  "FinanceApplication"),
 ("santa","Secret Santa","Free Secret Santa generator: online name draw, no sign-up | Tab & Tally",
  "Free online Secret Santa generator. Everyone picks their name from one shared link and sees only who they buy for. Optional wishlists. No sign-up, no emails.",
  "Secret Santa name draw, with no sign-up",
  "Run a Secret Santa online in a minute. The organiser adds the names and the draw is made once on the server. Everyone opens the shared link, taps their name and sees only who they are buying for. Nobody else can see a match unless the organiser chose to see the draw, and then the group is told.",
  ["Add the names and choose whether people can add wishlists.","Share the link or QR code with the group.","Everyone taps their own name to see who they are buying for."],
  [("Is this Secret Santa generator free?","Yes, free with no sign-up and no email addresses needed."),
   ("Can the organiser see who got who?","Only if they choose that when creating the draw, and then the group is told. Otherwise nobody, including the organiser, can see the matches."),
   ("Can the organiser change the draw?","Yes. They can add someone late, remove or rename someone, or redo the whole draw. Anyone whose match changes after they looked sees a note."),
   ("Can someone draw themselves?","No. Nobody gets themselves, and no two people simply swap."),
   ("Can couples be kept apart?","Yes. Add pairs to keep apart when you create the draw. Neither person will draw the other."),
   ("Can people add wishlists?","Yes, if the organiser allows it. A wishlist is visible only to the person buying for you.")],
  "LifestyleApplication"),
 ("whipround","Whip-round","Free whip-round: collect for a gift or leaving do | Tab & Tally",
  "Free online whip-round for gifts, leaving dos and group presents. Share one link, see who has chipped in and tick off what you have received. We never hold your money.",
  "Collect for a gift, card or leaving do",
  "Set up a whip-round with a target and a closing date. People add their name and amount, and you tick off each contribution once it arrives. A progress bar shows how much is pledged and received. Money never passes through Tab & Tally.",
  ["Create the pot with a target and a closing date.","Share the link. People say how much they are giving.","Tick each one off when you have received the money."],
  [("Does Tab & Tally collect the money?","No. People pay you directly. The tool only keeps track of who has paid."),
   ("Can contributors see what others gave?","Not by default. The organiser can choose to show who gave what.")],
  "FinanceApplication"),
 ("tally","Tally","Free live score keeper for game nights and leagues | Tab & Tally",
  "Free live scoreboard for game nights, pool, darts and quizzes. One person keeps score, everyone watches on their own phone. No sign-up.",
  "Keep score without the arguments",
  "Tally is a shared scoreboard. The scorekeeper taps a name to add or take off points, and everyone else watches the leaderboard update on their own phone. Choose whether the highest or lowest score wins.",
  ["Add the players and choose whether high or low wins.","Tap a name to add points. Undo the last score if you slip.","Share the code so everyone can watch."],
  [("Can others change the scores?","No. Only the scorekeeper link can change scores."),
   ("Does it work for golf or darts?","Yes. Choose lowest score wins for golf-style games.")],
  "GameApplication"),
 ("killerpool","Killer Pool","Killer pool tracker and rules: lives, ball numbers, re-rack | Tab & Tally",
  "Free killer pool tracker for the pub. Set the lives and house rules, deal ball numbers and track who is still in. Pub killer and own-ball killer, with a live view for everyone.",
  "Run a game of killer pool",
  "Set up pub killer or own-ball killer, choose the lives and house rules, and track who is still in. Pub killer supports up to 20 players with two lives, a final shot to win, and the player who pots the black covering the next re-rack.",
  ["Pick pub killer or own-ball killer and set the house rules.","Record each shot. Misses cost a life.","Share the code so everyone can follow who is still in."],
  [("How does pub killer work?","Players take turns to pot any ball to stay safe. A miss costs a life. The last player standing must pot a ball to win."),
   ("Who pays for the re-rack?","With the option on, whoever pots the black covers the cost of the next re-rack.")],
  "GameApplication"),
 ("pickers","Pickers","Random name picker, team maker, coin flip and dice | Tab & Tally",
  "Free random name picker, fair team splitter, order shuffler, coin flip and dice. Works on your phone with no sign-up. Nothing is stored.",
  "Pick a name, split into teams, flip a coin",
  "Pickers is a set of quick decision tools: pick a name from a hat, split people into fair teams, shuffle an order, flip a coin or roll dice. It runs entirely in your browser and saves nothing.",
  ["Type in the names.","Choose pick, teams, shuffle, coin or dice.","Get a fair result in one tap."],
  [("Is the result really random?","Yes. It uses your browser's secure random number generator."),
   ("Is anything saved?","No. Everything stays on your phone.")],
  "UtilitiesApplication"),
 ("sweepstake","Sweepstake","Free sweepstake generator for the World Cup, Grand National and office draws | Tab & Tally",
  "Free sweepstake draw generator. Add teams, horses or numbers and the people, and everyone gets a fair random share. Works for the World Cup, Grand National or the office.",
  "Run a sweepstake without the hat",
  "Add what is being drawn (teams, horses or numbers) and who is playing. The draw is shuffled and dealt fairly in one go, and everyone can see who got what. The organiser marks items out or as winners as the event goes on.",
  ["Add the teams, horses or numbers, one per line.","Add the people. Everyone gets a fair share.","Share the code. The organiser marks who is out or has won."],
  [("Is the sweepstake draw fair?","Yes. Both lists are shuffled and the items dealt out evenly, so nobody gets more than one extra."),
   ("Can I redo the draw?","No. It happens once, so check the names first."),
   ("Does it handle the prize money?","No. It only tracks the draw. You sort the stakes and prize yourselves.")],
  "GameApplication"),
 ("quiz","Quiz night","Free pub quiz scorer with live leaderboard | Tab & Tally",
  "Free quiz night scorer. Enter each team's points round by round and everyone watches the live leaderboard on their phone. Half points allowed. No sign-up.",
  "Score the quiz, live",
  "Enter each team's points after every round and share a live leaderboard. There is also a round-by-round grid. Half points, extra rounds and late teams are all supported.",
  ["Add the teams and the number of rounds.","Enter scores after each round.","Share the code so teams can watch the leaderboard."],
  [("Can I use half points?","Yes, scores can be whole or half points."),
   ("Can I add a round or team later?","Yes. You can add, rename or remove rounds and teams at any time.")],
  "GameApplication"),
 ("league","League","Free league table maker with fixtures for pool, darts and five-a-side | Tab & Tally",
  "Free league table maker. Add teams, generate fixtures, enter results and the table works itself out. For pool, darts, quizzes and five-a-side. No sign-up.",
  "A league table that keeps itself",
  "Add the teams or players and choose the points for a win and a draw. Generate fixtures so everyone plays everyone once, or home and away. Enter results and the table updates for everyone following.",
  ["Add the teams and set the points for a win and a draw.","Generate the fixtures, or add results as they happen.","Share the code so everyone can follow the table."],
  [("How is the league table ordered?","By points, then difference, then goals or frames scored, then name."),
   ("Can I change the points for a win?","Yes. Set the points for a win and a draw when you create the league.")],
  "SportsApplication"),
 ("signup","Sign-up sheet","Free online sign-up sheet for five-a-side, rotas and bring-a-dish | Tab & Tally",
  "Free online sign-up sheet. Set slots and places, share one link and people add their name. Full slots get a reserve list. No app, no accounts.",
  "A sign-up sheet everyone can fill in",
  "Make slots for a match, a rota, volunteers or who's bringing what, with a number of places if you need one. Share one link and people add their name from their phone. When a slot is full, extra names go on a reserve list and move up if someone drops out. The organiser can tick who has paid as a record only.",
  ["Add the slots and how many places each has, or leave it open.","Share the link. People tick what they're in for and add their name.","See who's in and who's on reserve. Reserves move up when someone drops out."],
  [("Do people need an account?","No. They open the link, tick what they are in for and type their name. Their phone remembers them so they can change it later."),
   ("What happens when a slot is full?","Extra names go on a reserve list in the order they joined, and move up automatically if someone drops out."),
   ("Can I track who has paid?","Yes. Switch on payment tracking and tick people off. It is a record only and only you see it. No money goes through Tab & Tally.")],
  "UtilitiesApplication"),
 ("finddate","Find a date","Find a date that works for everyone: free group date poll | Tab & Tally",
  "Free group date poll. Pick a few dates, share one link and everyone says yes, maybe or no. The best date rises to the top. No accounts or emails.",
  "Find a date that works for everyone",
  "Pick some possible dates, with a time or note if you like, and share one link. Everyone marks each date yes, maybe or no. The date with the most yeses rises to the top, and once you choose it everyone can add it to their calendar.",
  ["Pick a few dates. Add a time or note if it helps.","Share the link. Everyone answers yes, maybe or no.","Choose the winning date and add it to your calendar."],
  [("Is this like Doodle?","It does the same job, a shared date poll, but nobody needs an account or an email address, and it is free."),
   ("How is the best date picked?","By the most yes answers, then the most maybes, then the earliest date. The organiser makes the final choice."),
   ("Can people change their answers?","Yes. Their phone remembers them, and they can copy a private link to change answers on another device.")],
  "UtilitiesApplication"),
 ("giftlist","Gift list","Free gift list and wish list so nobody buys the same present | Tab & Tally",
  "Free shared gift list. Add what you'd like, share one link, and people quietly claim gifts so nobody doubles up. Claims stay hidden from you so it's still a surprise.",
  "A gift list nobody doubles up on",
  "Add the gifts you'd like, with a link or price if it helps, and share one link with family and friends. When someone claims a gift it shows as taken for everyone else, so nobody buys the same thing. Your own organiser page hides what has been claimed, so it stays a surprise.",
  ["Add the gifts. A link or a price helps people choose.","Share the link with the people buying.","People claim a gift. It's marked taken for everyone else, but not shown to you."],
  [("Will I see what people have claimed?","Not on your organiser page, if you keep the surprise setting on. Avoid opening the shared link yourself, as that shows what's taken."),
   ("Can two people claim the same gift?","No. Once a gift is claimed it is taken for everyone else. If someone changes their mind they can unclaim it."),
   ("Does it work for birthdays, Christmas and weddings?","Yes. It is a simple shared list for any occasion. Add links to any shop.")],
  "UtilitiesApplication"),
 ("predictions","Predictions","Free score prediction league for friends and the office | Tab & Tally",
  "Free football prediction league. Add the fixtures, everyone predicts the scores before kick-off, and the table works itself out. Any competition. Points only, no betting, no sign-up.",
  "Predict the scores with your mates",
  "Pick a competition and the fixtures and results fill in automatically, or add your own for anything with a score. Share one link and everyone predicts before kick-off. Picks lock at kick-off and stay hidden from others until then, and the table works itself out: points for the right result, more for the exact score.",
  ["Pick a competition, or add your own fixtures.","Share the link. Everyone joins with their name and predicts.","Results come in and the table updates for everyone."],
  [("Is this betting?","No. It is points and bragging rights only. No money goes through Tab & Tally."),
   ("Can people see each other's predictions?","Only once a match kicks off. Before that, each person sees just their own."),
   ("Where do the fixtures come from?","Pick a competition such as the Premier League, Championship, Champions League or World Cup and fixtures and results fill in automatically. Or add your own for anything with a score: Six Nations, darts, a local league.")],
  "GameApplication"),
 ("knockout","Knockout","Free knockout bracket maker for pool, darts and tournaments | Tab & Tally",
  "Free knockout bracket generator. Add up to 128 players or teams, get a fair draw with byes sorted, tap the winners and everyone follows the bracket live. No sign-up.",
  "Draw a knockout and run it from your phone",
  "Add the players or teams and get a single-elimination bracket. Shuffle for a random draw or seed them in order, and byes go to the top seeds automatically. Tap the winner of each match and they move into the next round. Share the code so everyone can follow the draw.",
  ["Add the players or teams, up to 128.","Choose a random draw or seeds. Byes are sorted for you.","Tap each winner. Share the code so everyone can follow."],
  [("What happens with an odd number of players?","The bracket is filled to the next size up (8, 16, 32 ...) and the spare places become byes for the top seeds, so nobody plays a bye in a later round."),
   ("Can I change a result?","Yes. Anything later that depended on it is cleared so you can re-enter it."),
   ("Is there a plate or losers' bracket?","Not yet. It is a straight knockout.")],
  "SportsApplication"),
 ("darts","Darts","Free darts scorer for 501, 301 and 701 with checkouts | Tab & Tally",
  "Free online darts scorer for 501, 301 and 701. Type each visit and it works out busts, checkout routes, legs, averages and 180s. Others follow the scores live. No app or sign-up.",
  "A darts scorer for the pub and the shed",
  "Score X01 darts on your phone: 501, 301 or 701, double out or straight out, first to however many legs, for up to eight players or teams. Type each visit's total and it handles busts, suggests a checkout route, rotates who throws first each leg, and keeps three-dart averages, 180s and best checkouts. Share the code so everyone can follow the board.",
  ["Add the players and choose 501, 301 or 701.","Type each visit. Busts and checkouts are worked out for you.","Share the code so everyone can follow the scores live."],
  [("Does it suggest checkouts?","Yes. When a player is on a finish it shows a route to aim for, such as T20 T20 Bull for 170, ending on a double when double out is on."),
   ("What counts as a bust?","Going below zero, leaving 1 with double out, or reaching zero without finishing on a double. The visit scores nothing and the throw passes on."),
   ("How is the average worked out?","Points scored per dart, times three. Busts count as three darts scoring nothing. On a checkout you say how many darts you used.")],
  "GameApplication"),
]

PAGES = [  # static pages: slug, title, description (head tags only)
 ("about","About Tab & Tally: free tools for groups"),
 ("privacy","Privacy policy | Tab & Tally"),
 ("contact","Contact | Tab & Tally"),
]

def esc(s): return html.escape(s, quote=True)
def ld(o): return '<script type="application/ld+json">' + json.dumps(o, ensure_ascii=False, separators=(",", ":")) + "</script>"

def head_block(url, title, desc, extra="", og=OG):
    return "\n".join([
        "    <!-- seo:start -->",
        f'    <link rel="canonical" href="{url}" />',
        '    <meta name="robots" content="index, follow, max-image-preview:large" />',
        f'    <meta property="og:type" content="website" />',
        f'    <meta property="og:site_name" content="Tab &amp; Tally" />',
        f'    <meta property="og:locale" content="en_GB" />',
        f'    <meta property="og:url" content="{url}" />',
        f'    <meta property="og:title" content="{esc(title)}" />',
        f'    <meta property="og:description" content="{esc(desc)}" />',
        f'    <meta property="og:image" content="{og}" />',
        '    <meta property="og:image:width" content="1200" />',
        '    <meta property="og:image:height" content="630" />',
        '    <meta name="twitter:card" content="summary_large_image" />',
        f'    <meta name="twitter:title" content="{esc(title)}" />',
        f'    <meta name="twitter:description" content="{esc(desc)}" />',
        f'    <meta name="twitter:image" content="{og}" />',
        *(["    " + extra] if extra else []),
        "    <!-- seo:end -->",
    ])

def set_head(text, block, title=None, desc=None):
    text = re.sub(r"[ \t]*<!-- seo:start -->.*?<!-- seo:end -->\n?", "", text, flags=re.S)
    if title:
        text = re.sub(r"<title>.*?</title>", f"<title>{esc(title)}</title>", text, flags=re.S)
    if desc:
        text = re.sub(r'<meta\s+name="description"\s+content="[^"]*"\s*/>', f'<meta name="description" content="{esc(desc)}" />', text, flags=re.S)
    return text.replace("</head>", block + "\n  </head>", 1)

GUIDE = {"santa":("secret-santa-generator","Secret Santa generator guide"),"sweepstake":("sweepstake-generator","Sweepstake generator guide"),
 "quiz":("pub-quiz-scorer","Pub quiz scorer guide"),"killerpool":("killer-pool-rules","Killer pool rules"),"league":("league-table-maker","League table maker guide"),
 "quidsin":("split-bills-with-friends","How to split bills with friends"),"whipround":("whip-round-for-a-gift","How to run a whip-round"),
 "pickers":("random-team-generator","Random team generator guide"),"tally":("card-game-score-keeper","Score keeper guide"),
 "signup":("sign-up-sheet-maker","Sign-up sheet guide"),"finddate":("group-date-poll","Group date poll guide"),"giftlist":("gift-list-maker","Gift list guide"),
 "predictions":("prediction-league","Prediction league guide"),"knockout":("knockout-bracket-generator","Knockout bracket guide"),
 "darts":("darts-scorer","Darts scorer guide")}

MORE_CSS = (".seo-more{max-width:520px;margin:0 auto;padding:32px 18px 48px;border-top:1px solid rgba(0,0,0,.12);font:inherit;line-height:1.55;color:inherit}"
            ".seo-more h2{font-family:\"Young Serif\",Georgia,serif;font-weight:400;font-size:1.35rem;line-height:1.2;margin:18px 0 8px}"
            ".seo-more h3{font-size:1rem;margin:14px 0 2px}.seo-more p{margin:0 0 10px}"
            ".seo-more ol{list-style:decimal;margin:0 0 10px;padding-left:22px}.seo-more .crumb,.seo-more .tools{font-size:.9rem}.seo-more a{color:inherit;text-underline-offset:3px}")

MORE_GUIDES = {"darts": [("darts-checkout-chart", "Darts checkout chart from 170")],
 "sweepstake": [("grand-national-sweepstake", "Grand National sweepstake 2027"), ("six-nations-sweepstake", "Six Nations sweepstake 2027")],
 "predictions": [("six-nations-sweepstake", "Six Nations prediction league")],
 "signup": [("how-to-organise-five-a-side", "How to organise five-a-side")],
 "pickers": [("how-to-organise-five-a-side", "How to organise five-a-side")]}

def pre(t):
    """Crawlable explanation, steps, FAQs and links. Sits after #root so it stays when the app loads."""
    slug, name, title, desc, h1, intro, steps, faqs, cat = t
    li = "".join(f"<li>{esc(s)}</li>" for s in steps)
    fq = "".join(f"<h3>{esc(q)}</h3><p>{esc(a)}</p>" for q, a in faqs)
    others = " · ".join(f'<a href="/{o[0]}/">{esc(o[1])}</a>' for o in TOOLS if o[0] != slug)
    guides = ([GUIDE[slug]] if slug in GUIDE else []) + MORE_GUIDES.get(slug, [])
    guide = "".join(f'<p><a href="/{g}/">{t}</a></p>' for g, t in guides)
    return (f'<!-- seo-more:start --><style>{MORE_CSS}</style><section class="seo-more" aria-label="About {esc(name)}">'
            f'<p class="crumb"><a href="/">Tab &amp; Tally</a> › {esc(name)}</p><h2>{esc(h1)}</h2><p>{esc(intro)}</p>'
            f'<h2>How it works</h2><ol>{li}</ol><h2>Questions</h2>{fq}{guide}'
            f'<h2>More free tools</h2><p class="tools">{others}</p>'
            f'<p class="crumb"><a href="/about/">About</a> · <a href="/privacy/">Privacy</a> · <a href="/contact/">Contact</a></p>'
            '</section><!-- seo-more:end -->')

def jsonld_tool(t):
    slug, name, title, desc, h1, intro, steps, faqs, cat = t
    url = f"{SITE}/{slug}/"
    app = {"@context": "https://schema.org", "@type": "WebApplication", "name": f"{name} by Tab & Tally", "url": url,
           "description": desc, "applicationCategory": cat, "operatingSystem": "Any (web browser)", "browserRequirements": "Requires JavaScript",
           "inLanguage": "en-GB", "isAccessibleForFree": True,
           "offers": {"@type": "Offer", "price": "0", "priceCurrency": "GBP"},
           "isPartOf": {"@type": "WebSite", "name": "Tab & Tally", "url": SITE + "/"}}
    faq = {"@context": "https://schema.org", "@type": "FAQPage",
           "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in faqs]}
    crumbs = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": "Tab & Tally", "item": SITE + "/"},
        {"@type": "ListItem", "position": 2, "name": name, "item": url}]}
    return ld(app) + "\n    " + ld(faq) + "\n    " + ld(crumbs)

for t in TOOLS:
    slug, name, title, desc = t[0], t[1], t[2], t[3]
    p = ROOT / slug / "index.html"
    s = p.read_text()
    s = set_head(s, head_block(f"{SITE}/{slug}/", title, desc, jsonld_tool(t), og=f"{SITE}/og/{slug}.png"), title, desc)
    s = re.sub(r"<!-- seo-pre:start -->.*?<!-- seo-pre:end -->", "", s, flags=re.S)
    s = re.sub(r"\n?[ \t]*<!-- seo-more:start -->.*?<!-- seo-more:end -->", "", s, flags=re.S)
    s = re.sub(r'(<div id="root">\s*</div>)', lambda m: m.group(1) + "\n    " + pre(t), s, count=1)
    p.write_text(s)

for slug, title in PAGES:
    p = ROOT / slug / "index.html"
    s = p.read_text()
    d = re.search(r'<meta\s+name="description"\s+content="([^"]*)"', s).group(1)
    d = html.unescape(d)
    p.write_text(set_head(s, head_block(f"{SITE}/{slug}/", html.unescape(re.search(r"<title>(.*?)</title>", s, re.S).group(1)), d)))

# hub
hub = ROOT / "index.html"
s = hub.read_text()
htitle = "Tab & Tally: free tools for groups, no sign-up"
hdesc = "Free tools for groups: split bills, Secret Santa, whip-rounds, sign-up sheets, date polls, gift lists, scoreboards, sweepstakes, prediction leagues, knockout brackets, darts scoring, quiz scoring and league tables. One shareable code, no sign-up."
items = [{"@type": "ListItem", "position": i + 1, "url": f"{SITE}/{t[0]}/", "name": t[1]} for i, t in enumerate(TOOLS)]
site = {"@context": "https://schema.org", "@graph": [
    {"@type": "WebSite", "@id": SITE + "/#website", "name": "Tab & Tally", "alternateName": ["Tab and Tally", "tabandtally.co.uk"],
     "url": SITE + "/", "inLanguage": "en-GB", "description": hdesc, "publisher": {"@id": SITE + "/#org"}},
    {"@type": "Organization", "@id": SITE + "/#org", "name": "Tab & Tally", "alternateName": "Tab and Tally", "url": SITE + "/",
     "logo": SITE + "/logo.png", "image": SITE + "/og.png", "email": "hello@tabandtally.co.uk", "areaServed": "GB",
     "description": "Free web tools for groups in the UK, run by Line Rate IT. Not connected with the Tab Tally bill-splitting app.",
     "parentOrganization": {"@type": "Organization", "name": "Line Rate IT"}},
    {"@type": "ItemList", "name": "Tab & Tally tools", "itemListElement": items}]}
s = set_head(s, head_block(SITE + "/", htitle, hdesc, ld(site)), htitle, hdesc)
hub.write_text(s)
print("seo blocks written for", len(TOOLS), "tools,", len(PAGES), "pages and the hub")
