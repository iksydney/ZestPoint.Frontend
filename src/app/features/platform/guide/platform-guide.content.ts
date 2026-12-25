import { Chapter, careful, list, notYet, p, section, steps, table, tip } from '../../help/manual.types';

/**
 * THE OPERATOR GUIDE: the words for the people who work in the platform console (/platform), kept as data like the company manual (features/help) and drawn with the same block renderer.
 * It is a separate, much smaller book on purpose: the manual is for the businesses that use ZestPoint, this is for the operators of ZestPoint itself, and the two have different readers, different
 * screens and no shared menu. It has two chapters so far (E-mail, and Signing in and your account); the screens that have no chapter are said so on the page, not left to look as if they were described.
 *
 * RULE (the same as the manual's, constitution Hard stop 9): write only what the console does today, checked against the screen and the server. A button or box named in bold must exist under that
 * name. A change to the E-mail screen, to the sign-in, or to the Security, Operators or Audit screens that moves or renames what is described here fixes the chapter in the same change, and the tour of the
 * screen (core/tour/platform-tours.ts) with it. e2e/platform-guide.spec.ts holds the E-mail chapter, and e2e/platform-security-guide.spec.ts the sign-in chapter, to the screens they describe.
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
      notYet('This guide has two chapters, **E-mail** and **Signing in and your account**. The other screens of the console (companies, plans, support, status, customers and people) are not described in it yet, and only the **E-mail**, **Security** and **Audit** screens have a tour.'),
      notYet('This guide can be read on this screen only. There is no printable version of it yet.'),
      notYet('The server\'s mail mode (live, allow-list or off) and its credential keys are set in the server\'s own settings. The **E-mail** screen shows them and works with them but cannot change them.')
    ])
  ]
};

export const SECURITY_CHAPTER: Chapter = {
  id: 'security',
  title: 'Signing in and your account',
  summary: 'How an operator signs in, what to do about a forgotten password, how to set up and use the second step, the recovery codes and the e-mailed code, what the Security, Operators and Audit screens do, how an Administrator helps an operator who is locked out, and what is not built yet.',
  roles: 'all',
  sections: [
    section('security-signin', 'How signing in works', [
      p('You sign in at **/platform/login** with your e-mail and password. What happens next depends on how the **server** is set, which is a setting of the server and not of this console. The **Security** screen says which it is.'),
      table(['The server is set to', 'What signing in asks of you'], [
        ['**Strict** (the default)', 'Every operator has a second step. If you were given a password, you must choose your own at the first sign-in. If you have no authenticator app yet you must set one up before you are let in. Then each sign-in asks for a code from the app.'],
        ['**Relaxed** (used while the new sign-in is being rolled out)', 'The password alone signs you in until you set up an authenticator app. Once you have one, each sign-in asks for a code from it. Nobody is made to set one up or to change a password.']
      ], 'How the server\'s setting changes the sign-in'),
      p('The steps, in the order they come, each only when the server asks for it:'),
      steps(
        '**E-mail and password.** If you cannot remember the password, **Forgot your password?** under the **Sign in** button takes you to a page that e-mails you a link (see **If you forget your password**, below).',
        '**Choose your own password**, if the one you have is the one you were handed. At least 12 characters, not the one you have now, and not containing your e-mail name.',
        '**Type the set-up code**: only on a strict server, and only after an Administrator reset your second step. The Administrator gives you a code of eight letters and numbers, in person or by phone, and you type it in the **Set-up code** box (capital or small letters, spaces and dashes make no difference). It works once and gives you five tries.',
        '**Protect your account**: set up an authenticator app (next section), if you have none.',
        '**Your recovery codes**: ten codes, shown once (next section). You say you have stored them, and you are in.',
        '**Your second step**: if you already have an authenticator app, type the six digits it shows. **Use a recovery code instead** takes one recovery code in their place, and **Send a code to my e-mail instead** (only if you have set up an e-mailed code, see below) sends six digits to your e-mail address.'
      ),
      p('Between one step and the next you have **ten minutes**. If you wait longer, or type five wrong codes at one step, the sign-in ends and you start again from the password, with a line that says why. **Start again** is always on the screen after the first step.'),
      p('Too many wrong passwords or codes lock the account for a while, and the screen says so in the same words whether or not the account exists. An Administrator can clear a lock (see **Operators**, below).'),
      p('If the server keeps a list of the addresses operators may sign in from (see **Where operators can sign in from**, below) and the address you are at is not on it, the sign-in says so in the server\'s own words instead of going on. It is the same at every step of the sign-in and on the pages that ask for or use a link.')
    ]),
    section('security-forgot', 'If you forget your password', [
      p('This needs the server to be able to send e-mail (see the **E-mail** chapter). The page where you ask is the same for everyone and tells nothing about who the operators are: it answers in the same words whether or not the address belongs to an operator.'),
      steps(
        'On the sign-in screen press **Forgot your password?**, type the e-mail address of your operator account and press **Send me a link**.',
        'Open the e-mail. The link works **once** and stops working after **30 minutes**. If nothing comes in a few minutes, look in the junk folder, then ask again. The server sends at most three links an hour for one address, and a new link ends the one before it.',
        'The link opens a page called **Choose a new password**. Type the new password twice (at least 12 characters) and press **Save my new password**. If the server will not take it, it says why and you can try another.',
        'The page says **Your password is changed. Sign in with it.** It does not sign you in: press **Go to sign in**. If you have an authenticator app, the sign-in asks for it as usual.'
      ),
      careful('Using the link signs you out of every place you were signed in, and it clears the locks that your own wrong tries put on your account. It also pauses an e-mailed code, if you have one, for 24 hours (your authenticator app and recovery codes are not touched). A link that was used, or is older than 30 minutes, shows **This link cannot be used**, and **Ask for a new link** takes you back to the page that asks.'),
      p('The link is opened in the browser and the secret part of it is removed from the address bar at once. Do not forward the e-mail. If you did not ask for a link, you can ignore it: your password stays as it is until the link is used.')
    ]),
    section('security-second-step', 'Setting up an authenticator app and the recovery codes', [
      steps(
        'Install an authenticator app on your phone (Google Authenticator, Microsoft Authenticator, 1Password and Authy all work).',
        'In the app choose to add an account and **scan the picture** on the screen. If the app cannot read it, choose to type a key and type the **key shown under the picture**.',
        'Give the device a name (for example **Ada\'s phone**) and type the **six digits** the app shows now.',
        'Press **Confirm the app**. A wrong code says so and you can try again.'
      ),
      p('The first app you set up also makes your **ten recovery codes**. They are shown **once** on the screen after it: copy them, save them as a file or print them, keep them somewhere safe and away from your phone, and tick that you have stored them. Each code works **once**, in place of the six digits, on the day your phone is lost.'),
      careful('The key and the recovery codes are shown only once. The server keeps only a sealed copy of the key and a scrambled copy of each code, so nobody, you included, can see them again. Lose the phone and the codes together, and there is no button in the console for it yet (see the end of this chapter).'),
      p('Each six-digit code can be used **once**. If the code you typed was already used a moment ago, wait for the next one the app shows.')
    ]),
    section('security-email-code', 'The e-mailed code', [
      p('Besides the authenticator app you can set up a code that is sent to your e-mail address. It is an **extra** second step and never a replacement: you need an authenticator app as well, **Administrators do not use it**, and the authenticator app and the recovery codes always work. It is there for the day the phone is out of reach and you still have your mailbox.'),
      steps(
        'On the **Security** screen, in the part **E-mailed code**, press **Set up an e-mailed code**. If the button is not there, the part says why in one line (for example that the server cannot send e-mail, that you have no authenticator app yet, or that you are an Administrator).',
        'The **Confirm it is you** box may come first (see below). Then a code is sent to the address shown, with part of it hidden. Type the six digits in **The six digits from the e-mail** and press **Confirm**. **Send a new code** sends another one.',
        'It is added to **Your second step**: the row says **E-mail** and where the codes are sent, with part of the address hidden. To take it away, press **Remove** beside it: the Security screen says **E-mailed code removed.** Your authenticator apps and recovery codes are not changed.'
      ),
      p('At sign-in, at the step **Your second step**, **Send a code to my e-mail instead** sends a six-digit code that works for **ten minutes** and **once**. Type it in the box and press **Sign in**. **Send again** asks for another; the server lets one go out a minute after the last and five in an hour, and the screen says so in the server\'s own words if you ask too often.'),
      careful('A sign-in with an e-mailed code does not count as a recent proof: the first important change after it (see **Confirming it is you**) asks for a code from your authenticator app. For 24 hours after a password-reset link is used, the server does not offer the e-mailed code at sign-in and will not set one up; if you have none, the Security screen says from when it can be set up again. An e-mailed code that the server keeps but does not ask for (you became an Administrator, or you no longer have a working authenticator app) is marked **Not in use** in the list, with the reason.')
    ]),
    section('security-screen', 'The Security screen', [
      p('**Security**, beside your name at the top right, is the screen for your own account. It has six parts:'),
      list(
        '**This server** says whether the server is strict or relaxed, whether it can set up an authenticator app, and until when your last confirmation lasts.',
        '**Your second step** lists the apps you have set up, with when each was last used, and the e-mailed code if you have one. **Add an authenticator app** adds another (a second phone is a good idea); **Remove** takes one away. A strict server will not let you remove the last app. Under the list, **E-mailed code** (see the section above) sets that up.',
        '**Recovery codes** says how many of your ten are unused. **Make new recovery codes** retires the old ones and shows ten new ones, once.',
        '**Change your password** takes your password now and the new one twice. It signs you out of every other place you are signed in.',
        '**Where you are signed in** lists every sign-in of yours: the browser, the address, how you signed in and when. **Sign out** ends one; **Sign out everywhere else** ends all but this one.',
        '**Where operators can sign in from** says whether the server limits the addresses operators can sign in from, and whether the address you are at now is on its list. It shows how many entries the list holds and never the entries. The list is a setting of the server (see **Administrators: the settings the console only shows**) and cannot be changed on this screen.'
      ),
      p('The **Tour of this screen** button at the top right walks through it.')
    ]),
    section('security-confirm', 'Confirming it is you', [
      p('Some changes are too important to be made by whoever happens to be at an unlocked screen: adding or removing a second step (the e-mailed code included), making new recovery codes, changing a password, adding or changing an operator on a strict server, unlocking or signing out an operator, sending an operator a reset link or resetting an operator\'s second step (always, on a relaxed server too), and downloading the audit trail. For these the server asks for a **recent proof** that you are at the keyboard, and the console shows a box called **Confirm it is you**.'),
      list(
        '**A code from my authenticator app**: the six digits it shows now.',
        '**One of my recovery codes**: it is used up by doing this.',
        '**My password**: offered only on a relaxed server, and only to an operator who has no authenticator app yet. Once you have one, the password alone is never enough.'
      ),
      p('Give it once and you can make changes for the next **ten minutes**; signing in with your second step starts those ten minutes too, so you are usually asked only after a long pause. **Cancel** leaves the change undone. A wrong code is counted like a wrong code at sign-in. The box never offers the e-mailed code: it is a way to sign in, not a proof at the keyboard.')
    ]),
    section('security-operators', 'Operators: second step, locks and sign-outs', [
      p('The **Operators** screen (Administrators only) shows, for each operator:'),
      list(
        '**Second step**: **None yet**, or **Authenticator app** (with how many), and a hover shows the devices and when each was last used. It never shows a key or a code.',
        'Status marks beside **Active** or **Switched off**: **Locked** (too many wrong passwords or codes; the operator cannot sign in for a while), **Waiting for first sign-in** (never signed in), **Must choose a new password** (on a strict server they will be asked to at the next sign-in), **Reset link waiting** (a link was sent to them and has not been used or run out) and **Second step reset, waiting for the person** (see **Helping an operator who is locked out**, below).',
        'On a strict server, a mark that says **Handed-over password works until** and a time, or **Handed-over password has run out**: a password an Administrator typed for them stops working three days after it was given if they have not signed in by then, and then they need a link (**Send reset link**).'
      ),
      table(['Button', 'What it does'], [
        ['**Unlock**', 'Appears on a locked operator. Clears the lock that the operator\'s own wrong tries put on the account, so they can try again at once. A lock on an address stays.'],
        ['**Sign out everywhere**', 'Signs the operator out of every place they are signed in. They can sign in again with their password and second step. Not offered for your own line: use the Security screen.'],
        ['**Switch off** / **Switch on**', 'Switches an operator off or on, as before. A switched-off operator is signed out at once.'],
        ['**Send reset link**', 'Active operators other than yourself. E-mails them a link to choose a new password (see **Helping an operator who is locked out**, below).'],
        ['**Reset second step**', 'Active operators other than yourself. Removes their second step and gives you a one-time set-up code to read out to them (see below).']
      ], 'The buttons on the Operators screen'),
      p('**Add operator** asks for a name, an e-mail and a role, and then **How they get in**:'),
      list(
        '**E-mail them a link to choose their own password** is the choice when the server can send e-mail. You never see the link: it goes to the operator\'s own mailbox, works once and stops working in 24 hours. There is no password box.',
        'The other choice is **Type a password and give it to them in person**, with an **Initial password** of at least 12 characters. It is the only choice when the server cannot send e-mail (the box says so).'
      ),
      p('On a strict server adding or changing an operator asks you to confirm it is you first, and the new operator must choose their own password and set up an authenticator app at their first sign-in.')
    ]),
    section('security-admin-reset', 'Helping an operator who is locked out (Administrators)', [
      p('Two buttons on the **Operators** screen get an operator back in. Both are for Administrators, both are on the rows of active operators other than yourself (ask another Administrator for your own), and both always ask you to **confirm it is you** first, on a relaxed server too. Both need the server to be able to send e-mail: the page says so when it cannot.'),
      table(['The operator has lost', 'Press', 'What happens'], [
        ['the password', '**Send reset link**', 'You confirm with **Send the link**. A link to choose a new password is e-mailed to the operator\'s own address: you never see it. It works once and stops working in 24 hours, and when they use it they are signed out everywhere else. The row shows **Reset link waiting** until it is used or runs out. An operator who has never signed in and has no password gets an activation link instead, which works the same way.'],
        ['the phone and the recovery codes together (the second step)', '**Reset second step**', 'You type why and press **Reset second step**. It removes every second step and recovery code of the operator, cancels their password, signs them out everywhere and e-mails them a link to choose a new password. You get a one-time set-up code to read out to them. The operator and every Administrator are told by e-mail that it was done, you included.']
      ], 'The two ways to help an operator'),
      steps(
        'Press **Reset second step** on the operator\'s row. Type **Why** in the box (5 to 500 characters; the count under it shows how many you have typed). The words are written in the Audit trail with your name, and they are in the e-mail that tells the operator and every Administrator what was done.',
        'The box then shows the **one-time set-up code** in large letters, with **Copy the code**, the time it stops working (by your clock; it lasts 24 hours) and a warning. **Check you are speaking to the person before you read this code out.** Read it out in person or by phone. Do not send it in a message or an e-mail next to the link.',
        'The code is shown only now and is not kept anywhere on the screen: **Done** closes the box and it is gone. Closing the box any other way asks first. If you lose it, reset the second step again to get a new one.',
        'The operator opens the link from their e-mail and chooses a new password. At the next sign-in, on a strict server, they type the code at **Type the set-up code** and then set up a new authenticator app and get new recovery codes. The row says **Second step reset, waiting for the person** until they have.'
      ),
      careful('The set-up code works once, gives the person five tries and stops working after 24 hours. On a relaxed server nobody is made to set up a second step, so the code is not asked for there and lapses unused. The link in the e-mail and the code are two separate things on purpose: give the code only to the person, and only after you are sure who you are speaking to.')
    ]),
    section('security-admin-host', 'Administrators: the settings the console only shows', [
      p('Four things about operator sign-in are decided in the **server\'s own settings**, by the person who runs the server. The console shows their state and cannot change them. Where the host writes settings as environment variables, a colon is written as two underscores (**Platform__AllowedIps** for **Platform:AllowedIps**).'),
      table(['Setting', 'What it does'], [
        ['**Platform:AllowedIps**', 'The addresses operators may sign in from: addresses and ranges separated by commas or semicolons, for example 203.0.113.7;198.51.100.0/24. Not set: no limit. When it is in force, a request from an address that is not on it is refused with the server\'s words at every step of the sign-in, on the pages that ask for and use a link, when a session is renewed and on every operator action; signing out is never refused. List the **office, a VPN\'s exit address and any home** people work from, and for IPv6 the whole **/64** of a network, because a home line\'s address changes inside it.'],
        ['**Platform:AllowedIpsReportOnly**', 'Set to true, the list only reports: a request from an address that is not on it is written down once in 15 minutes in the Audit trail (**Sign-in from an address that is not allowed**) and is allowed. While it is true, every Administrator sees a note at the top of the console. It is how the list is tried before it is made to count.'],
        ['**Platform:RecoverOperatorEmail** and **Platform:RecoverOperatorTicket**', 'The way back for the day the only Administrator has lost the second step and nobody in the console can help. Both must be set. At the next start the server ends that operator\'s second steps, recovery codes and password and e-mails them a link that works for 24 hours; it does it once for each ticket text (a date and a word that has not been used before). Then **remove both settings** and restart. It needs e-mail to work and **App:BaseUrl** to be set, otherwise it changes nothing and the server\'s log says why. The Audit trail records it as done by the server\'s settings.'],
        ['**App:BaseUrl**', 'The web address of the screens. Every link in an e-mail (the reset link and the activation link) is made from it, so no link can be sent without it, or without an e-mail provider that works (see the **E-mail** screen). An Administrator sees a note at the top of the console when the server cannot send e-mail.']
      ], 'The settings and what they do'),
      steps(
        'Before anything else, deploy the new server together with, or after, the new console screens: the links in e-mails open **/platform/reset**, which only the new console has.',
        'Set **App:BaseUrl** and an e-mail provider that has passed its test-send, so that links and e-mailed codes can go out.',
        'Keep the server on **Relaxed** while operators get used to it (the roll-out setting), then move it to **Strict** when everyone has a second step.',
        'For the address list: ask each person to read **Your address now is …** on their Security screen (if it is the address of a proxy, fix the server\'s network settings first, or everybody is listed as the proxy). Set **Platform:AllowedIps** **and** **Platform:AllowedIpsReportOnly** to true and restart. Watch the Audit trail for some days. When every row of **Sign-in from an address that is not allowed** is somebody you do not know, remove the report-only setting and restart.'
      ),
      careful('If everybody is locked out by the address list (a wrong list, a proxy that makes everyone look the same, a person whose address changed), the console cannot help, by design: clear **Platform:AllowedIps** in the server\'s settings, or add the address, and restart. A list with a value and no valid entry shuts everybody out.')
    ]),
    section('security-audit', 'The Audit trail', [
      p('**Audit** (Administrators and support leads) is the record of what operators did on the platform: sign-ins and refusals, security changes, adding and changing operators, billing and plan changes, support and people actions, status-page posts and the e-mail settings. Each row says who, what, when and from which address. Nothing on the screen can change or delete a row, and the details never show a password, code, key or token.'),
      steps(
        'It opens on the **last seven days**. Change **From** and **To** to look further back; one view shows at most 90 days.',
        'Narrow it with **Who**, **Kind of action**, **Action**, **Company**, words in the **text** box, or **Only what went wrong**, then press **Show**. **Back to the last 7 days** clears them.',
        'Rows come **fifty at a time**, newest first, with a count of all that match. **Older** and **Newer** move between pages. **Show details** opens a row\'s own record.',
        '**Download as CSV** saves the rows that match as a file for a spreadsheet, up to 50,000 rows. It asks you to confirm it is you first, and the server writes down that the file was made.'
      ),
      p('Failed sign-ins for an account that does not exist are written down only once for each address in a quarter of an hour, so the record cannot be filled by trying.'),
      p('The record also holds what this chapter\'s new steps do, each under a kind of action of its own that **Kind of action** and **Action** offer: a sign-in refused because of its address, a set-up code used, an e-mailed sign-in code sent, a password reset link asked for and used, an activation link or a reset link sent to an operator, an operator\'s second step reset, and an operator recovered by the server\'s settings. None of them holds a code, a link or an address of a mailbox.'),
      p('The **Tour of this screen** button walks through it.')
    ]),
    section('security-banners', 'The notes at the top of the console', [
      p('A note under the top bar appears when something about sign-in deserves attention, with a link to where it is put right. None is shown while all is in order.'),
      table(['The note says', 'What it means'], [
        ['You have no second step yet', 'You are on a relaxed server and have no authenticator app: your password alone signs you in. The link goes to the Security screen.'],
        ['This server is set to relaxed', 'Administrators only. A second step is asked only of operators who have set one up. It is the setting for the roll-out; strict is the safe setting once everyone has a second step.'],
        ['At least one active operator has no second step yet', 'Administrators only. The Operators screen shows which.'],
        ['The list of addresses operators may sign in from only reports for now', 'Administrators only. **Platform:AllowedIpsReportOnly** is on: an address that is not on the list is written down and still allowed. The link goes to the Security screen, which says whether your own address is on the list.'],
        ['This server cannot send e-mail now', 'Administrators only. Reset links, activation links and e-mailed codes are not sent until e-mail works. The link goes to the E-mail screen.'],
        ['The first operator\'s password is still in the server\'s settings', 'Administrators only. The server was started with the first operator\'s password in its settings. It is good for nothing after the first sign-in and should be removed by the person who runs the server (the setting is called Platform__BootstrapPassword).']
      ], 'The notes and what they mean')
    ]),
    section('security-limits', 'What is not here yet', [
      notYet('A reset link, an activation link and an e-mailed code need the server to be able to send e-mail. Where it cannot, **Forgot your password?** still answers in its usual words but no e-mail is sent, and **Send reset link** and **Reset second step** are refused in the server\'s own words: ask the person who runs the server. An Administrator cannot reset their own second step, so a second Administrator is worth having.'),
      notYet('The second step is an authenticator app and recovery codes, with the e-mailed code as an extra for operators who are not Administrators. Passkeys are not built yet.'),
      notYet('The list of addresses operators may sign in from, and its report-only mode, are set in the server\'s settings, and the console only shows whether they are on. There is no screen to change the list.'),
      notYet('Whether the server is strict or relaxed, the secret it seals the authenticator keys with, the web address its links use and the way back through the server\'s settings are set in the server\'s own settings. The console shows them and works with them but cannot change them.')
    ])
  ]
};

/** Every chapter of the operator guide, in reading order. */
export const OPERATOR_GUIDE: readonly Chapter[] = [EMAIL_CHAPTER, SECURITY_CHAPTER];
