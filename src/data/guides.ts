/**
 * Guide notes — our own words about a work or a city, shown on /works/[slug]
 * and /cities/[slug] above or beside the listings. They give a searcher (and a
 * first-time visitor) a reason to stay: what the work is, how to go to the
 * ballet in that city, where to sleep near the house.
 *
 * Rules: our own words only (never a house's or publisher's text); facts that
 * do not move (history, venues, neighbourhoods) — never dates, casts or prices,
 * which belong to the checked listings. 150–300 words each. A slug without an
 * entry simply shows no notes.
 *
 * DRAFTS (2026-12-18): written as a factual base for the owner to rewrite in
 * the voice of a working dancer — add what only a dancer knows (what to watch
 * for, where to sit, the house from the inside). Add a work/city: one entry.
 */

export interface GuideNote {
  /** Small-caps eyebrow above the heading. */
  eyebrow: string
  heading: string
  paragraphs: string[]
  /** Optional short list (e.g. where to stay). */
  list?: { title: string; items: string[] }
}

export const workGuides: Record<string, GuideNote> = {
  nutcracker: {
    eyebrow: 'About the work',
    heading: 'The ballet of the winter season',
    paragraphs: [
      'The Nutcracker was first danced at the Mariinsky Theatre in St Petersburg in December 1892, to a score Tchaikovsky wrote for it, with choreography by Lev Ivanov after Marius Petipa’s plan. The story comes, by way of Alexandre Dumas, from E.T.A. Hoffmann’s tale of a girl, a Christmas present and a night when the toys come alive.',
      'Almost every company has its own version, and they differ more than the title suggests: the heroine may be Clara or Marie, a child or a young woman; the second act may be the Kingdom of Sweets or something else entirely. Choosing between productions is half the pleasure — a traditional staging in a gilded house, or a reimagining by a living choreographer.',
      'It is the most performed ballet in the world, so runs are long and December nights sell first. Matinées are common and suit a first visit with children; the Grand Pas de Deux of the Sugar Plum Fairy and her prince comes near the end of the second act.',
    ],
  },
  'swan-lake': {
    eyebrow: 'About the work',
    heading: 'The ballet most people picture',
    paragraphs: [
      'Swan Lake had its first, unsuccessful premiere at the Bolshoi in Moscow in 1877. The version the world knows is the 1895 St Petersburg revival by Marius Petipa and Lev Ivanov, made after Tchaikovsky’s death — Ivanov’s lakeside acts, Petipa’s court scenes.',
      'Prince Siegfried falls in love with Odette, a princess turned into a swan by the sorcerer Rothbart, and is tricked into swearing his love to Odile, her double. One ballerina traditionally dances both — the white swan and the black — and the third-act pas de deux, with Odile’s thirty-two fouettés, is the ballet’s best-known passage.',
      'Endings vary from tragic to triumphant depending on the production, and many companies now set it in a new frame. It is long — usually with two intervals — and a full evening at the ballet in the classic sense.',
    ],
  },
  giselle: {
    eyebrow: 'About the work',
    heading: 'The great Romantic ballet',
    paragraphs: [
      'Giselle was first danced in Paris in 1841, at the Opéra’s Salle Le Peletier, with music by Adolphe Adam and choreography by Jean Coralli and Jules Perrot. It is the summit of the Romantic ballet: the age of the long white tutu, of dancing on pointe as a sign of the otherworldly.',
      'In the first act a village girl dies of a broken heart on learning that the man she loves, Albrecht, is a nobleman promised to another. In the second, among the Wilis — the ghosts of betrayed brides — she protects him through the night until dawn.',
      'It is a ballet for actors as much as dancers: the mad scene that closes the first act is one of the great tests of a ballerina. The white second act, with the corps de ballet of Wilis, is often the part people remember most.',
    ],
  },
}

export const cityGuides: Record<string, GuideNote> = {
  paris: {
    eyebrow: 'Going to the ballet in Paris',
    heading: 'Two houses, one company',
    paragraphs: [
      'The Paris Opera Ballet — the oldest national ballet company in the world — dances in two theatres. The Palais Garnier, completed in 1875 in the 9th arrondissement, is the gilded house of the Grand Staircase and the Chagall ceiling; the Opéra Bastille, opened in 1989 in the 12th, is the large modern stage shared with the opera.',
      'Check which theatre a run is in before booking a hotel: they are about twenty minutes apart on the métro. At Garnier, the cheapest seats can have restricted views — the house lists them as such.',
    ],
    list: {
      title: 'Where to stay',
      items: [
        'Opéra and Grands Boulevards (9th) — a walk from Garnier',
        'Le Marais (3rd–4th) — between both houses',
        'Bastille (11th–12th) — for runs at the Opéra Bastille',
      ],
    },
  },
  london: {
    eyebrow: 'Going to the ballet in London',
    heading: 'Covent Garden and beyond',
    paragraphs: [
      'The Royal Ballet and The Royal Opera share the Royal Opera House in Covent Garden. English National Ballet’s main London seasons are usually at the London Coliseum, near Trafalgar Square, and at Sadler’s Wells in Islington — so check the venue on each run.',
      'Covent Garden and the Coliseum are a short walk apart in the West End, which makes it easy to see two performances on one trip.',
    ],
    list: {
      title: 'Where to stay',
      items: [
        'Covent Garden and the Strand — on the doorstep of both West End houses',
        'Bloomsbury — quieter, a short walk away',
        'Islington — for seasons at Sadler’s Wells',
      ],
    },
  },
  vienna: {
    eyebrow: 'Going to the ballet in Vienna',
    heading: 'The house on the Ring',
    paragraphs: [
      'The Vienna State Ballet dances mainly at the Wiener Staatsoper on the Ringstrasse, which opened in 1869 and runs a nightly repertory of opera and ballet for most of the year. Some ballet evenings take place at the Volksoper in the 9th district, about fifteen minutes away by U-Bahn or tram — check the venue on each run.',
      'Standing places at the Staatsoper are famously inexpensive and sold close to the performance; seated tickets for popular nights go early.',
    ],
    list: {
      title: 'Where to stay',
      items: [
        'Innere Stadt (1st district) — a walk from the Staatsoper',
        'Wieden and Mariahilf (4th, 6th) — just outside the Ring, often better value',
      ],
    },
  },
  'new-york': {
    eyebrow: 'Going to the ballet in New York',
    heading: 'Lincoln Center',
    paragraphs: [
      'Lincoln Center on the Upper West Side is home to New York City Ballet, at the David H. Koch Theater, and to the Metropolitan Opera, whose house also hosts American Ballet Theatre’s spring season. Three of the world’s major companies, one plaza.',
      'The plaza is a short subway ride from Midtown; the 1 train stops at 66 St–Lincoln Center.',
    ],
    list: {
      title: 'Where to stay',
      items: [
        'Upper West Side — a walk from Lincoln Center',
        'Midtown West and Columbus Circle — a few stops away, with the widest choice',
      ],
    },
  },
}
