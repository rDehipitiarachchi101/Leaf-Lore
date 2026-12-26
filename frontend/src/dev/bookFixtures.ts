import type { Book, Me, Session } from '../api'

/** Everything the server would say about one reader. book: null means no current read (a 404). */
export type BookState = {
  label: string
  me: Me
  startingPage: number
  book: Book | null
  sessions: Session[]
}

const reader: Me = { id: 7, displayName: 'Ada Reyes', email: 'ada@example.com', dailyPageGoal: 20, demo: false }

const lanternOrchard: Book = {
  title: 'The Lantern Orchard',
  authors: 'Mira Calloway',
  publishedDate: '2021-04-13',
  genre: 'Fantasy',
  format: 'Paperback',
  isbn: '9780000000002',
  asin: 'B0DEMO0001',
  averageRating: 4.12,
  pageCount: 312,
}

function sitting(id: number, day: number, pagesRead: number, goalPages: number, pulledForward: string, dragged: string): Session {
  const date = new Date(Date.UTC(2025, 11, 1 + day))
  return { id, localDate: date.toISOString().slice(0, 10), loggedAt: date.toISOString(), pagesRead, goalPages, pulledForward, dragged }
}

export const bookStates = {
  demo: {
    label: 'Demo',
    me: reader,
    startingPage: 0,
    book: lanternOrchard,
    sessions: [
      sitting(1, 0, 22, 20, 'The opening image of the orchard lit at dusk.', 'Three pages of family tree.'),
      sitting(2, 2, 18, 20, 'The burnt corner of the orchard map.', 'Fell asleep twice.'),
      sitting(3, 4, 20, 20, 'A lantern only lights for someone who has told it a true thing.', 'Too many keepers at once.'),
    ],
  },
  // A real title (Defoe, 1719), a full credits line, and more pages logged than the catalog says the book has
  long: {
    label: 'Long title',
    me: { ...reader, displayName: 'Aleksandra Wiśniewska-Kowalczyk', dailyPageGoal: 20 },
    startingPage: 0,
    book: {
      title:
        "The Life and Strange Surprizing Adventures of Robinson Crusoe, of York, Mariner: Who lived Eight and Twenty Years, all alone in an un-inhabited Island on the Coast of America, near the Mouth of the Great River of Oroonoque; Having been cast on Shore by Shipwreck, wherein all the Men perished but himself. With An Account how he was at last as strangely deliver'd by Pyrates",
      authors:
        'Daniel Defoe, Aleksandra Wiśniewska-Kowalczyk (editor), Christopher Alexander Montgomery III (introduction), María José de la Cruz y Fernández (notes), Konstantin Oberhauser-Wettstein (illustrator)',
      publishedDate: '1719-04-25',
      genre: 'Fiction / Classics / Action & Adventure / Survival Stories',
      format: 'Library Binding, Large Print, Illustrated Edition',
      isbn: '9780000000019',
      asin: 'B0DEMO0002',
      averageRating: 4,
      pageCount: 312,
    },
    sessions: [
      sitting(1, 0, 290, 20, 'The footprint.', 'Lists of salvaged stores.'),
      sitting(
        2,
        2,
        41,
        20,
        'https://example.com/workspaces/reading/notes/9f8e7d6c5b4a?tab=comments&filter=unresolved&sort=newest',
        'Donaudampfschifffahrtsgesellschaftskapitän turned up in a footnote.',
      ),
    ],
  },
  // An anonymous work. The authors column is NOT NULL, so "no author" reaches the page as an empty string
  noAuthor: {
    label: 'No author',
    me: reader,
    startingPage: 0,
    book: {
      title: 'ألف ليلة وليلة',
      authors: '',
      publishedDate: null,
      genre: null,
      format: null,
      isbn: null,
      asin: 'B0DEMO0003',
      averageRating: null,
      pageCount: null,
    },
    sessions: [],
  },
  // Every count at exactly 1, and the shortest title
  one: {
    label: 'One book',
    me: { ...reader, displayName: 'Jo', dailyPageGoal: 1 },
    startingPage: 0,
    book: { ...lanternOrchard, title: 'Q', authors: 'Jo', pageCount: 1 },
    sessions: [sitting(1, 0, 1, 1, 'It.', 'No.')],
  },
  empty: { label: 'Empty shelf', me: reader, startingPage: 0, book: null, sessions: [] },
  // One slow book, a page or two every day for a year
  year: {
    label: '365 sittings',
    me: reader,
    startingPage: 0,
    book: { ...lanternOrchard, title: 'The Lantern Orchard: Collected Edition', pageCount: 1284 },
    sessions: Array.from({ length: 365 }, (_, i) =>
      sitting(i + 1, i, 1 + (i % 5), 20, `Day ${i + 1}: one more lantern lit.`, 'Only had a few minutes.'),
    ),
  },
} satisfies Record<string, BookState>

export type BookStateName = keyof typeof bookStates
