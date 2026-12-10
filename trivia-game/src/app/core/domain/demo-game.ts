import { Game } from './model';

/** The built-in game to try the host screen with. A fresh copy on every call. */
export function demoGame(): Game {
  return {
    id: 'demo',
    title: 'טריוויה חיה',
    gameNumber: '03-555-0100',
    roomCode: '4821',
    participants: [
      { name: 'דנה כהן', phone: '050-111-2233' },
      { name: 'יוסי לוי', phone: '052-444-5566' },
      { name: 'נועה אברהם', phone: '054-777-8899' },
      { name: 'אורי שמש', phone: '053-222-3344' },
      { name: 'מיכל ברק', phone: '058-666-7788' },
    ],
    question: {
      text: 'מהי בירת אוסטרליה?',
      options: ['סידני', 'קנברה', 'מלבורן', "פרת'"],
      correctIndex: 1,
    },
    followUpQuestions: [
      {
        text: 'מהי בירת קנדה?',
        options: ['טורונטו', 'אוטווה', 'ונקובר', 'מונטריאול'],
        correctIndex: 1,
      },
    ],
  };
}
