import { Chapter, careful, list, notYet, p, section, steps, table, tip } from '../../help/manual.types';

/**
 * THE OPERATOR GUIDE: the words for the people who work in the platform console (/platform), kept as data like the company manual (features/help) and drawn with the same block renderer.
 * It is a separate, much smaller book on purpose: the manual is for the businesses that use ZestPoint, this is for the operators of ZestPoint itself, and the two have different readers, different
 * screens and no shared menu. It has one chapter so far (E-mail); the screens that have no chapter are said so on the page, not left to look as if they were described.
 *
 * RULE (the same as the manual's, constitution Hard stop 9): write only what the console does today, checked against the screen and the server. A button or box named in bold must exist under that
 * name. A change to the E-mail screen that moves or renames what is described here fixes this chapter in the same change, and the tour of the screen (core/tour/platform-tours.ts) with it.
 * e2e/platform-guide.spec.ts holds the chapter to the screen it describes.
 */
export const OPERATOR_GUIDE_TITLE = 'The operator guide';
export const OPERATOR_GUIDE_SUBTITLE = 'How the platform console works, for the people who run ZestPoint itself.';

export const EMAIL_CHAPTER: Chapter = {
  id: 'email',
  title: 'E-mail',
  summary: 'How ZestPoint\'s own e-mail goes out, how to set a provider up and switch to it safely, and how to see what became of the mail.',
  roles: 'all',
  sections: [
    section('email-what', 'What the E-mail screen is for', [
      p('ZestPoint sends e-mail of its own: replies to support tickets, a new-ticket alert and a late-reply alert for the support team, demo requests, plan notices to companies, sign-in links for people, a notice when an e-mail setting is changed, and incident notices. All of it goes out through one **provider**: a mail account or a mail service that you set up on the **E-mail** screen.'),
      p('Only administrators see **E-mail** in the top bar. Support leads and support agents do not. A company\'s own e-mail (its invitations and its orders to suppliers) is not set up here: it is on that company\'s own **Messages** screen.'),
      p('The screen has two tabs. **Providers** is where you set mail up. **Delivery** is where you see what became of it.'),
      tip('The **Tour of this screen** button at the top right walks through the screen in about a minute. It starts by itself the first time you open the screen, and you can take it again whenever you like. Which tours you have taken is kept for your account, so it follows you to another browser or device.')
    ]),
    section('email-kinds', 'The kinds of provider', [
      p('You choose a kind when you add a provider, and the form then asks for exactly what that kind needs: the list of kinds and their boxes comes from the server, so a new kind appears here without the screen being changed.'),
      table(['Kind', 'What it is', 'What you are asked for'], [
        ['**SMTP mail account**', 'Any mail account reached with a user name and a password. For Gmail use the server smtp.gmail.com, port 587 and an App Password, not the account\'s own password.', 'Mail server, port (587, 25 or 2525), security, user name, **password** (secret), from address, from name, reply-to address.'],
        ['**Mailgun (web interface)**', 'The Mailgun service, reached over HTTPS, so it works where a host closes the mail ports. Add and verify your sending domain in Mailgun first.', '**API key** (secret), sending domain, region (US or EU), from address, from name, reply-to address.'],
        ['**Postmark (web interface)**', 'The Postmark service, reached over HTTPS. A new Postmark account only sends once Postmark has approved it.', '**Server token** (secret), message stream (outbound unless you use another), from address, from name, reply-to address.'],
        ['**Capture**', 'Keeps the last 50 messages in memory on the server and sends nothing, so a development or test machine can show that mail would have gone out. It is not available on a production server.', 'Nothing.']
      ], 'The kinds of provider the E-mail screen can add today'),
      p('Every kind has its usual limits on messages a minute and a day. They are shown on the provider\'s card and can be changed in the form.')
    ]),
    section('email-add', 'Adding a provider', [
      steps(
        'Open **E-mail** and press **Add a provider**.',
        'Choose the **Kind of provider**, and give it a **Name on this screen**.',
        'Fill in the boxes. A box that holds a password, a key or a token shows dots as you type. Leave the two limit boxes empty to keep the kind\'s usual limits.',
        'Type **your own password**. It is asked again because these settings decide where ZestPoint\'s mail goes. The server checks it and does not keep it.',
        'Press **Add it (not in use yet)**.'
      ),
      p('The provider appears as a card, marked **Not in use**. It carries no mail yet: the next section says how it gets there.'),
      careful('What you type into a secret box is sealed on the server and **never shown again**. The card shows only a mask, and editing a provider never puts a saved secret back into a box: to change one, type the new one over it.'),
      p('Each setting on a card says where its value comes from: **This screen** (typed here), **Server settings** (the server\'s own settings), **Default** (the kind\'s usual value) or **Not set**.')
    ]),
    section('email-switch', 'Testing a provider and making it primary', [
      steps(
        'On the provider\'s card press **Send test to me**. The test message goes to you alone, never to anyone else.',
        'When the test passes the card says **Tested** with the time. Until then **Make primary** and **Make fallback** are switched off, and the card says why.',
        'Press **Make primary**, read what will happen, type your password and confirm. The **primary** provider carries ZestPoint\'s mail.',
        'If you want a second provider to take over when the primary cannot send, press **Make fallback** on it in the same way.'
      ),
      p('**Who sends the mail** at the top of the screen always says which provider is primary and which is the fallback. With no primary, ZestPoint\'s own mail is not sent at all, and the box says so. **Swap primary and fallback** appears when there are both.'),
      p('A provider that is primary cannot be switched off or deleted: make another one primary first. A fallback has to be switched off before it can be deleted. A provider that carries no mail can be deleted at any time; that erases what was saved in it and cannot be undone, though its history stays in the audit trail.'),
      p('Editing the settings of a provider that carries mail needs a passing test of the new values first (**Send a test to me with these values**, in the edit form), and the change then waits like any other.')
    ]),
    section('email-waits', 'Why a change waits', [
      p('Every sign-in link and invitation ZestPoint sends passes through the provider that carries mail, so whoever controls it could read them. That is why a change of provider is never made by one person alone in one step.'),
      list(
        'The **first** provider you make primary, when none is carrying mail yet, takes effect at once.',
        'Every **later** change of which provider carries mail, or of the settings of one that does, needs **another administrator to approve it** with their own password.',
        'If you are the **only** administrator, the change takes effect **after 24 hours** instead. Until then you can cancel it, and every administrator is told by e-mail.',
        'A change that nobody decides within seven days is dropped.'
      ),
      p('Changes that have not taken effect are listed under **Waiting changes**, each with why it is waiting. An administrator who did not ask for a change can **Approve** it (the password is asked again) or **Refuse it**; the one who asked can **Cancel my change**. Open **Why a change waits** on the screen for the same explanation.')
    ]),
    section('email-vault', 'The credential key and the masks', [
      p('The passwords and keys typed on this screen are sealed under a **credential key** that is kept in the server\'s own settings and never in the database. The box called **Credential key** says whether a key is set and how many saved secrets are sealed under each key.'),
      list(
        'With **no key set**, nothing secret can be saved on this screen. A provider can still use the server\'s own settings.',
        'When the server has been given a newer key, **Re-seal to the current key** moves every saved secret under it, so the older key can be taken out of the server\'s settings.',
        'A saved secret that cannot be opened with the keys the server has is reported, and its provider cannot be used until you type the secret again (**Edit**).'
      )
    ]),
    section('email-mode', 'What the server itself allows', [
      p('A note under **Who sends the mail** appears when the server is not set to send real e-mail to anyone. That is a setting of the server, not of this screen, and the screen does not change it.'),
      table(['The note says', 'What it means'], [
        ['Sends real e-mail to anyone', 'Nothing is shown: this is how a live server runs.'],
        ['Only to the addresses on its allow-list', 'Real e-mail goes only to the addresses on the list; with an empty list nothing real leaves. A capture provider keeps messages on the server.'],
        ['Sends no real e-mail at all', 'Only a capture provider can carry mail, so the whole path can be seen working. Nothing reaches a real person.'],
        ['The server is set to use only its own mail settings', 'The providers on this screen are ignored until that setting is taken away.']
      ]),
      p('When the server cannot deliver, **This server cannot send mail on its own account right now** says why, and what is waiting stays waiting.')
    ]),
    section('email-delivery', 'The Delivery tab', [
      p('**Delivery** shows what became of the mail. The four boxes at the top are **Waiting** (and how long the oldest has waited), **Accepted today** (messages a provider took), **Refused or lost tries today** (tries, not messages) and **Gave up**. A red number on the tab is the count of messages that gave up.'),
      list(
        '**Each provider today** shows how much of its day each provider has used, and **Paused until** a time when a provider has been failing and is being left alone for a while.',
        '**ZestPoint\'s own mail** lists the queue. **Details** opens a message; **Send again** and **Cancel** appear on a message that can be sent again or cancelled.',
        '**Companies\' failed e-mails** lists what a company\'s own **Messages** screen could not send, by company, kind and reason. It never shows what was written. **Put back in the queue** gives a company\'s failed e-mails another round.',
        '**Notices that gave up** lists plan and payment notices to companies that were tried the most times allowed. **Try again** gives one another round; **Dismiss** hides one that is no longer needed.'
      )
    ]),
    section('email-incidents', 'E-mail on the Status screen', [
      p('Every update of an incident (Investigating, Identified, Monitoring, Resolved) is e-mailed to every company: to the company\'s business e-mail and its active owners, each address once, with the same words for everyone. On the **Status** screen each update has one small line under it that says what became of that e-mail:'),
      table(['The line says', 'What it means'], [
        ['E-mail not sent yet', 'The update is saved and is waiting for the server\'s next mail run. Nothing is lost if the server is busy: it is picked up again.'],
        ['E-mailed to N companies, M skipped; K sent, W waiting, F failed', 'N companies were written to and M had no usable address. Then, counted from the queue as it is now: K messages were taken by a provider, W are still waiting for a try and F gave up.'],
        ['Not e-mailed', 'The update was posted before incident e-mails existed. Nothing is sent for it afterwards.'],
        ['Not e-mailed. E-mail was not set up on this server when this update was due, so no company was e-mailed.', 'The server could not send mail when the update was due, so no message was made for it.'],
        ['Not e-mailed. This update was more than 12 hours old when the mail worker reached it, so it was not e-mailed.', 'The update had waited more than 12 hours before the worker got to it, so no message was made.']
      ]),
      p('These counts are for operators. The public status page and the banner inside the application never show them, or how many companies there are.')
    ]),
    section('email-limits', 'What is not here yet', [
      notYet('This guide has one chapter, **E-mail**. The other screens of the console (companies, plans, support, status, customers, people and operators) are not described in it yet, and only the **E-mail** screen has a tour.'),
      notYet('This guide can be read on this screen only. There is no printable version of it yet.'),
      notYet('The server\'s mail mode (live, allow-list or off) and its credential keys are set in the server\'s own settings. The **E-mail** screen shows them and works with them but cannot change them.')
    ])
  ]
};

/** Every chapter of the operator guide, in reading order. */
export const OPERATOR_GUIDE: readonly Chapter[] = [EMAIL_CHAPTER];
