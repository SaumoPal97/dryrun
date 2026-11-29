// The library. Each entry is a specific moment with a specific person,
// written the way you'd describe it to a friend over a drink.

export type Push = 'fair' | 'defensive' | 'immovable';

export interface Scenario {
  id: string;
  deck: string;
  title: string;
  person: { name: string; role: string };
  situation: string; // second person, what's going on
  hard: string; // why this one is awkward
  wrong: string; // what people usually do
  goal: string; // what you want to walk out with
  opener: string; // what they'll probably say first
  tactics: string[]; // how this person pushes back
  push: Push;
}

export const DECKS = [
  { id: 'no', title: 'Saying no', blurb: 'Without the twenty words of apology in front of it.' },
  { id: 'feedback', title: 'Feedback that stings', blurb: 'For when being nice has stopped working.' },
  { id: 'more', title: 'Asking for more', blurb: 'Money, help, a title you are already doing the job of.' },
  { id: 'endings', title: 'Endings', blurb: 'Short conversations that feel very long.' },
  { id: 'home', title: 'Closer to home', blurb: 'The ones nobody rehearses, because it feels cold to.' },
];

export const SCENARIOS: Scenario[] = [
  {
    id: 'friday-asks',
    deck: 'no',
    title: 'The 4pm Friday request, again',
    person: { name: 'Rob', role: 'your manager' },
    situation:
      'Rob has a habit of dropping urgent work on you late on Fridays. You have lost three weekends this quarter and you are tired.',
    hard: 'He is genuinely nice about it, and he always says this is the last time.',
    wrong: 'You say yes before he has finished the sentence, then resent it all weekend.',
    goal: 'Not this weekend. And agree a cut-off for Friday asks from now on.',
    opener: "Hey, sorry, I know it's late. Quick one, this really can't wait until Monday.",
    tactics: ['apologises warmly but keeps asking', 'says it is the last time', 'hints that leadership is watching'],
    push: 'defensive',
  },
  {
    id: 'second-team',
    deck: 'no',
    title: "Turning down the team nobody else wants",
    person: { name: 'Meera', role: 'your director' },
    situation:
      'Meera wants you to take over a second team on top of yours, with no extra help, because their lead just quit.',
    hard: 'It is framed as a compliment and a step up. Saying no sounds unambitious.',
    wrong: 'You negotiate the details of a yes instead of deciding whether it is a yes.',
    goal: 'Either a real no, or a yes with a headcount and an end date attached.',
    opener: "I'll be honest, you were the first name that came up. Everyone thinks you're ready.",
    tactics: ['flatters', 'says it is temporary', 'asks "I thought you wanted to grow?"'],
    push: 'defensive',
  },
  {
    id: 'scope-creep',
    deck: 'no',
    title: '“We assumed that was included”',
    person: { name: 'Tom', role: 'a client' },
    situation:
      'Tom keeps adding features to a fixed-price project. This week it is a whole new reporting section, and he expects it free.',
    hard: 'He is your biggest client and he pays on time.',
    wrong: 'You do it quietly to keep the peace and lose money on the project.',
    goal: 'Get the new work quoted separately, without souring the relationship.',
    opener: "So the reporting bit, that's just part of what we agreed, right? We assumed that was included.",
    tactics: ['acts surprised', 'mentions other agencies', 'asks for a goodwill gesture'],
    push: 'immovable',
  },
  {
    id: 'always-late',
    deck: 'feedback',
    title: 'Good work, always late',
    person: { name: 'Leo', role: 'a designer on your team' },
    situation:
      'Leo does lovely work, but he has missed three dates in six weeks and the engineers are now waiting on him every sprint.',
    hard: 'His work really is good, and nobody has told him the dates matter.',
    wrong: 'You open with so much praise that the actual point gets lost.',
    goal: 'He understands the impact, and you agree what changes from this week.',
    opener: 'Hey! Is this about the onboarding screens? I think they came out really well.',
    tactics: ['steers back to quality', 'says nobody told him the date was fixed', 'goes quiet and a bit hurt'],
    push: 'defensive',
  },
  {
    id: 'former-peer',
    deck: 'feedback',
    title: 'You used to sit next to her',
    person: { name: 'Kim', role: 'your former teammate, now your report' },
    situation:
      'Since you were promoted, Kim has started skipping stand-ups and talking over you in planning. You were close.',
    hard: 'Pulling rank on a friend feels terrible, and she knows it.',
    wrong: 'You joke about it, she laughs, and nothing changes.',
    goal: 'Name the behaviour plainly and agree how you will work together now.',
    opener: "Ooh, a one-to-one with the boss. Should I be worried?",
    tactics: ['uses humour to deflect', 'says "come on, it\'s me"', 'implies you have changed'],
    push: 'defensive',
  },
  {
    id: 'meetings-up',
    deck: 'feedback',
    title: 'Telling your manager the meetings are the problem',
    person: { name: 'Sara', role: 'your manager' },
    situation:
      'Sara has added four recurring meetings for your team. Nobody has had a clear afternoon in a month and output is sliding.',
    hard: 'She set them up, she likes them, and she asked for your input once already. You said they were fine.',
    wrong: 'You hint at it so politely that she does not notice it was feedback.',
    goal: 'Get at least two of the meetings cut or made optional.',
    opener: "Sure, what's up? I've only got fifteen minutes, then I'm in the planning sync.",
    tactics: ['asks which meetings you would cut', 'points out you said they were fine', 'pulls up a metric'],
    push: 'fair',
  },
  {
    id: 'raise',
    deck: 'more',
    title: 'Two years on the same salary',
    person: { name: 'Nadia', role: 'your manager' },
    situation:
      "You've taken on a lot more since your last raise two years ago, and you know people in similar roles are paid more.",
    hard: "Nadia likes you, and you're worried asking will change that.",
    wrong: 'You never say a number, so she never has to respond to one.',
    goal: 'Say a number out loud, and leave with a decision or a date for one.',
    opener: "Hi! You said you wanted to talk about something. What's on your mind?",
    tactics: ['says budgets are set until April', 'praises you instead of answering', 'asks you to write it up first'],
    push: 'fair',
  },
  {
    id: 'title',
    deck: 'more',
    title: "The title you're already doing the job of",
    person: { name: 'Owen', role: 'your manager' },
    situation:
      "For six months you've been running the team's planning and hiring. Your title still says the level below.",
    hard: '"Let\'s see how next quarter goes" has been the answer twice already.',
    wrong: 'You list your achievements and forget to actually ask for anything.',
    goal: 'A clear yes, or the exact things you still need to show, with a date.',
    opener: "Promotion stuff? Sure. Remind me where we left it last time.",
    tactics: ['says the timing is bad', 'asks for more evidence', 'mentions the calibration process'],
    push: 'defensive',
  },
  {
    id: 'behind',
    deck: 'more',
    title: 'Admitting you are behind, before it is too late',
    person: { name: 'Priyanka', role: 'the project lead' },
    situation:
      "Your part of the launch is two weeks behind. You've been hoping to catch up. You won't.",
    hard: "You said 'on track' in the last three updates.",
    wrong: 'You lead with excuses, so it sounds like you want sympathy rather than help.',
    goal: 'Say it plainly, own it, and come with a plan and a specific ask.',
    opener: "You wanted five minutes? Is this about the launch?",
    tactics: ['asks why she is only hearing this now', 'gets sharp, then practical', 'asks what you need'],
    push: 'defensive',
  },
  {
    id: 'role-cut',
    deck: 'endings',
    title: 'Their role is being cut',
    person: { name: 'Marcus', role: 'someone on your team' },
    situation:
      "The company is cutting Marcus's role. It isn't about his performance. You have to tell him today.",
    hard: 'He has a new baby and he trusts you.',
    wrong: 'You talk for so long before saying it that he guesses, and you lose control of the conversation.',
    goal: 'Say it in the first minute, be kind and clear, and cover what happens next.',
    opener: "Hey. HR's in the calendar invite. That's not usually a good sign, is it?",
    tactics: ['asks "was it something I did?"', 'goes quiet', 'asks about severance and references'],
    push: 'fair',
  },
  {
    id: 'resigning',
    deck: 'endings',
    title: "Telling your manager you're leaving",
    person: { name: 'Hannah', role: 'your manager' },
    situation:
      "You've accepted another offer. Hannah hired you and has been good to you. You start in four weeks.",
    hard: 'You feel guilty, and she will try to keep you.',
    wrong: 'You leave the door open by accident and spend a week fending off counter-offers.',
    goal: 'Make it clear the decision is final, and leave on good terms.',
    opener: "Oh, you look serious. Everything alright?",
    tactics: ['asks if it is money', 'offers to fix whatever it is', 'appeals to loyalty to the team'],
    push: 'defensive',
  },
  {
    id: 'drop-ins',
    deck: 'home',
    title: 'Dropping by without asking',
    person: { name: 'Mum', role: 'your mother' },
    situation:
      'Your mum has a key and lets herself in a few times a week, usually with comments about the state of the kitchen.',
    hard: 'She means well, she is lonely, and she will take it personally.',
    wrong: 'You get defensive about the kitchen instead of talking about the key.',
    goal: 'Agree she texts before coming over, and keep it warm.',
    opener: "I brought soup. Have you eaten anything today that didn't come in a box?",
    tactics: ['makes it about food or care', 'says "so I need an appointment now?"', 'brings up how she raised you'],
    push: 'defensive',
  },
  {
    id: 'lending',
    deck: 'home',
    title: 'The friend you keep lending money to',
    person: { name: 'Danny', role: 'an old friend' },
    situation:
      "Danny owes you money from three separate 'just until payday' loans. Now he's asking again.",
    hard: "You've known him since school, and it isn't the money so much as the pattern.",
    wrong: 'You say yes one more time to avoid the awkwardness.',
    goal: 'A clear no to this one, and a plan for what he already owes.',
    opener: "Mate, I hate asking. It's just till the 28th, I swear.",
    tactics: ['reminds you of old favours', 'gets a bit hurt', 'promises it is the last time'],
    push: 'defensive',
  },
  {
    id: 'chores',
    deck: 'home',
    title: 'Splitting the house stuff, again',
    person: { name: 'Jess', role: 'your partner' },
    situation:
      "You're doing most of the cooking, cleaning and remembering. You've raised it before, things improved for a week.",
    hard: 'It is easy for this to turn into a fight about everything else.',
    wrong: 'You list every unwashed mug from the past month.',
    goal: 'Agree a specific split you will both actually keep to.',
    opener: "Is this the chores thing? I thought we sorted that.",
    tactics: ['says "I do loads, you just don\'t notice"', 'brings up something you forgot', 'gets tired and wants to stop'],
    push: 'fair',
  },
];

export const WHO_OPTIONS = [
  'someone on my team',
  'my manager',
  'a peer',
  'a client',
  'family',
  'a friend',
  'someone else',
];

export function deckOf(id: string) {
  return DECKS.find((d) => d.id === id);
}
