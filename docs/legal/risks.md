# Legal risks

This is a draft. A lawyer who knows the law that applies has to read it before anybody relies on it.

Every risk that was found in Apex AP, the most serious first. "The product" says what the program already does, "Left" says what somebody still has to do, and who. All sources were read on January 2, 2027. Where only a second-hand text could be read, it says so. What could not be confirmed stands at the end.

| | Risk | Who has to act |
| :--- | :--- | :--- |
| 1 | The name is close to registered trademarks of a company in the same business | Owner, before anything is shown in public |
| 2 | Selling without a company, a checked contract and insurance | Owner and lawyer, before the first sale |
| 3 | Promising that the connection to Business Central works, before it ran against a real one | Owner, before the first sale |
| 4 | Bank accounts and tax IDs of suppliers, and the key that lies beside them | Customer |
| 5 | It is not clear how far the source code is protected by copyright | Owner and lawyer |
| 6 | Keeping too long, or too short | Customer |
| 7 | Taxes on the sale | Owner and tax adviser |
| 8 | Exports: the software contains encryption and comes with its source code | Owner and lawyer, before anybody outside of the United States gets it |
| 9 | California privacy law at the customer | Customer |
| 10 | Employees are watched more than they know | Customer |
| 11 | Mistakes in reading, and advice that the program does not give | Done in the texts, keep it so |
| 12 | Licenses of parts by others | Owner at each release |
| 13 | Internal controls at companies that are listed | Customer and its auditors |
| 14 | Keeping records for taxes | Customer |
| 15 | Accessibility | Owner, when a customer asks for a report |
| 16 | Electronic approvals | Customer |
| 17 | Names of Microsoft and others | Owner |
| 18 | People in the European Union or the United Kingdom | Owner decides whether to sell there |
| 19 | Cookies and tracking | Nobody, as long as nothing is added |
| 20 | Small things | Owner |

## 1. The name "Apex AP"

**What could happen.** APEX Analytix, LLC sells software and services for accounts payable and supplier management under the name apexanalytix. Its registrations include APEXANALYTIX, APEXPORTAL and APEXRECOVERY, several of them for accounts payable. "AP" only says what the software is for, so "Apex" is the part that people remember, and it is the same. What counts is whether buyers could think that both come from the same company, and marks do not have to be identical for that. They could demand that the name goes, and money. Every screen, document, address and contract would have to change after customers know the name. Other companies use "Apex" for software too, for example, as is generally known, Oracle and Salesforce for tools of developers.

**The product.** The name stands in the logo, the titles, the emails, the cookies, the audit trail, the packages and the documents. Nothing has been sold under it yet.

**Left.** Choose another name now, or have a trademark lawyer search and give an opinion in writing first. Before that, buy no domain, print nothing and show it to no customer. A new name has to be searched as well. Owner.

**Sources.** List of the registrations at [gleanmark.com](https://gleanmark.com/owner/apexanalytixllc), a private service, not checked at the trademark office. What they sell: [apexanalytix.com](https://www.apexanalytix.com/). Rules: [uspto.gov, likelihood of confusion](https://www.uspto.gov/trademarks/search/likelihood-confusion) and [15 U.S.C. 1125(a)](https://www.law.cornell.edu/uscode/text/15/1125).

## 2. Selling without a company, a contract and insurance

**What could happen.** A customer pays the wrong account or pays twice, and says that the software should have noticed. Without a contract that limits liability, the seller owes the whole damage, and a person who sells without a company owes it with everything they have. Between businesses, warranties can be excluded and damages limited, but only if the text does it right: it has to mention merchantability, it has to be easy to see, and a remedy that fails can bring the full liability back. What is said in a demonstration or in an offer can become a warranty.

**The product.** [A license agreement](license-agreement.md) and [a refund policy](refund-policy.md) are drafted, with these parts in bold. The terms of use say that the computer can read a page wrong. Screens and documents were checked for promises.

**Left.** Found or name the company that sells. Fill in the blanks (`node scripts/ready-to-sell.mjs`). Have both drafts checked by a lawyer, above all sections 10 to 14. Get an offer for errors and omissions insurance and cyber insurance. Sell nothing and deliver no trial before that is signed. Owner and lawyer.

**Sources.** Uniform Commercial Code [2-313](https://www.law.cornell.edu/ucc/2/2-313), [2-316](https://www.law.cornell.edu/ucc/2/2-316) and [2-719](https://www.law.cornell.edu/ucc/2/2-719). This is the model text. Each state has its own version, and courts do not always apply it to software licenses.

## 3. Business Central has not been tried for real

**What could happen.** The connection was built and tested against a copy of Business Central that was made for tests. [Its own notes](../../packages/business-central/README.md) say that nothing ran against a real tenant yet, and list eleven things to try. If it is sold as working and then books twice, wrongly or not at all, that is a broken promise about the main function.

**The product.** It looks for an invoice there before it posts, compares totals, and stops when something differs. The screens now say that it looks first, instead of promising that it can never post twice. For other systems that fetch invoices themselves, the screens now ask people to check first.

**Left.** Work through the eleven points in a sandbox, and write down the result. Until then, say in every offer that this is open. Owner.

## 4. Bank accounts and tax IDs, and the key beside them

**What could happen.** Somebody gets into the server. Most invoices show the bank account of the supplier, and some suppliers are people who work alone, whose tax ID can be their Social Security number. Then state laws ask for notices to these people and to authorities within a short time, and a company that did not protect the data reasonably can be fined, and sued in California. Most of these laws make an exception for encrypted data, but not when the key was taken too.

**The product.** Bank accounts and tax IDs in the records, the pages of invoices and the backups are encrypted with AES-256-GCM. Passwords are fingerprints. Somebody who gets only the database, only the pages or only a backup cannot read the accounts. But the key `MASTER_KEY` lies on the same server, because the program needs it. Whoever takes over the server or its disk has both, and then the exception for encrypted data is gone. The installation guide says so and asks for an encrypted disk. [The notes for customers](data-protection.md) have a plan for the day when data got out.

**Left.** Encrypt the disk, keep a copy of the key apart from backups, let administrators in only from the own network, write a security program, and ask the bank whether the rules of Nacha apply. Customer. Consider fetching the key from a service for keys in a later version. Owner.

**Sources.** New York: [General Business Law 899-aa](https://www.nysenate.gov/legislation/laws/GBS/899-AA), 30 days, account number also alone if it opens the account, and [899-bb](https://www.nysenate.gov/legislation/laws/GBS/899-BB), safeguards and disposal. Massachusetts: [201 CMR 17.02](https://www.law.cornell.edu/regulations/massachusetts/201-CMR-17-02) and, as quoted by a search of [mass.gov](https://www.mass.gov/regulations/201-CMR-1700-standards-for-the-protection-of-personal-information-of-ma-residents), a written program and encryption on public networks and portable devices. California: [Civil Code 1798.82](https://california.public.law/codes/civil_code_section_1798.82), private copy of the text, 30 calendar days since 2026, and [1798.150](https://cppa.ca.gov/regulations/pdf/ccpa_statute.pdf), $114 to $855 for each person and incident [since January 1, 2027](https://www.cppa.ca.gov/regulations/cpi_adjustment.html). Nacha: [phase two of the rule](https://www.nacha.org/news/phase-two-supplementing-data-security-rule-takes-effect-june-30), two million entries a year.

## 5. Who owns the source code

**What could happen.** Large parts of Apex AP were written with the help of artificial intelligence. The Copyright Office says that copyright does not cover what a machine made alone, and that instructions to it are not enough by themselves. So it is open how much of the code is protected. Somebody who copies it might be hard to stop, and a seller who promises to own everything may promise too much.

**The product.** The draft of the license treats the source code as a trade secret, gives a license instead of naming an owner of every line, and asks the customer to keep the code secret.

**Left.** Write down what people decided, designed and rewrote, and keep the history of the code. Check that the terms of the tools that were used give the results to you. Have everybody who worked on it sign that their part belongs to the company. Ask the lawyer how far section 10 and section 12 of the license can go. Owner and lawyer.

**Source.** [Copyright and Artificial Intelligence, Part 2](https://www.copyright.gov/ai/Copyright-and-Artificial-Intelligence-Part-2-Copyrightability-Report.pdf), January 2025. The statement that much of the code was written this way comes from the owner.

## 6. Keeping too long, or too short

**What could happen.** New York asks to dispose of certain data within a reasonable time after it is no longer needed. California wants companies to say how long they keep things and to keep them no longer than they need. On the other side, invoices that are deleted too early are missing in an audit, and deleting during a lawsuit can be punished.

**The product.** Administrators choose after how many years finished invoices go, five at the least. It begins 30 days later, and finance controllers and auditors get an email before. Pages, decisions and comments go along, and the copies in the backup follow. Details of people who left can be taken out. Nobody can delete a single invoice. Until somebody chooses a time, invoices stay. The audit trail stays without an end, with the names in it. What nobody needs goes by itself: ended sessions, wrong passwords, text of emails at once and the rest after 90 days, sender and subject of old mails after 90 days, and days away when they are over.

**Left.** Choose the time together with a tax adviser, and set it to Never as soon as a lawsuit or an audit begins. Customer. Ask the lawyer whether the audit trail needs an end too. Owner.

**Sources.** [899-bb](https://www.nysenate.gov/legislation/laws/GBS/899-BB), [Civil Code 1798.100 and 1798.105](https://cppa.ca.gov/regulations/pdf/ccpa_statute.pdf).

## 7. Taxes on the sale

**What could happen.** A license for software that is not made for one customer is taxed in some states like goods. New York taxes it, also when it is downloaded. A seller who does not collect the tax can owe it. If the seller is not a United States company, the customer may have to keep back 30 percent of the fee for the Internal Revenue Service, unless a form or a treaty says otherwise.

**The product.** The license says that prices are without taxes. Apex AP itself does not calculate taxes for the seller.

**Left.** Ask a tax adviser for each state where a customer sits. Have the right form ready, W-9 or one of the W-8 forms. Owner.

**Sources.** [New York Tax Bulletin on computer software](https://www.tax.ny.gov/pubs_and_bulls/tg_bulletins/st/computer_software.htm), [irs.gov on withholding](https://www.irs.gov/individuals/international-taxpayers/nra-withholding). Other states were not checked.

## 8. Exports

**What could happen.** Software with encryption falls under the Export Administration Regulations. Programs for the processes of a business, whose encryption only serves that purpose, are named as an example of what is not controlled as an encryption item. But source code with encryption that is not public can need a request before it leaves the country, and customers of Apex AP get the source code. Giving it to somebody in another country counts too. Sanctions forbid some countries and people altogether.

**The product.** It uses AES, SHA-2, Argon2 and TLS from Node.js and known packages, and no encryption of its own design. The license has a clause about exports.

**Left.** Have the product classified, and write the result down. Sell only inside of the United States until then. Check each customer against the sanctions lists. If your company or its developers work outside of the United States, ask about the rules there as well. Owner and lawyer.

**Sources.** [bis.gov, 5A002.a](https://www.bis.gov/learn-support/encryption-controls/5a002-a.1-a.5), [15 CFR 740.17](https://www.law.cornell.edu/cfr/text/15/740.17) with (b)(2)(i)(B) about source code, and [bis.gov, items not subject to the rules](https://www.bis.gov/learn-support/encryption-controls/encryption-items-not-subject-to-ear), which says that using open source parts does not make a product public.

## 9. California privacy law, and the other states

**When it matters.** The California Consumer Privacy Act counts for a company that does business in California and had more than $28,488,750 in revenue in the year before, or buys, sells or shares the data of 100,000 people or households in a year, or gets half of its revenue from selling or sharing data. A group that needs Apex AP is often that large. In California, the law also covers employees and contacts at other companies. The exceptions for them ended on January 1, 2023.

Twenty-three states have such a law, or 24 with Florida. Most of the others leave out people who act for a company or as employees. Virginia, Texas and Colorado say so in their definitions. Not every state was checked.

**What could happen.** The customer has to tell people what it collects when it does, and answer requests within 45 days. Fines are $2,849 for each violation, and $8,547 when it was on purpose.

**The product.** `/privacy` opens before somebody signs in, and the invitation links to it. It lists what is kept, why and how long. Administrators enter an address for questions. The notes for customers say how to answer a request, and which exceptions fit the audit trail.

**Left.** Add the page to the notice for employees, and answer requests. Customer. The seller falls under the law for its own customers and contacts only when it reaches these sizes. If it gets data for support, Annex 3 of the license makes it a service provider. Owner.

**Sources.** [CCPA statute](https://cppa.ca.gov/regulations/pdf/ccpa_statute.pdf), 1798.100, 1798.105, 1798.130, 1798.140(d) and 1798.145(m) and (n), [amounts since January 1, 2027](https://www.cppa.ca.gov/regulations/cpi_adjustment.html), [Virginia 59.1-575](https://law.lis.virginia.gov/vacode/title59.1/chapter53/section59.1-575/), Texas 541.001 and Colorado 6-1-1303 as quoted by a search. Number of states: [Future of Privacy Forum, December 2026](https://fpf.org/wp-content/uploads/2026/12/FPF-2026-Anatomy-of-a-State-Comprehensive-Privacy-Law-Report-R2.pdf) and [MultiState](https://www.multistate.us/insider/2026/10/28/twenty-four-states-now-have-comprehensive-consumer-privacy-laws).

**A promise is a promise.** What the page about privacy says has to be true, or it is a deceptive practice under [15 U.S.C. 45](https://www.law.cornell.edu/uscode/text/15/45). A test, `apps/web/test/legal.test.ts`, compares its times and cookies with the code.

## 10. Watching employees

**What could happen.** The audit trail records what each person does, with network addresses. The reports show how many decisions each approver made, how many wait, and how long they usually took. New York asks employers to tell new employees in writing when they monitor email or the use of the internet, and to have it confirmed. Employees can also feel watched, and in other countries their representatives have a say.

**The product.** The page about privacy and the terms of use say that it is recorded and who sees it. Colleagues no longer get to know when somebody was last here and whether they use codes. Only administrators and those who check the accounts do.

**Left.** Tell employees, and decide whether the reports about approvers are used to judge people. Customer.

**Source.** New York [Civil Rights Law 52-c](https://www.nysenate.gov/legislation/laws/CVR/52-C*2). Whether an audit trail counts as monitoring in this sense could not be confirmed.

## 11. Mistakes in reading, and advice

**What could happen.** Somebody trusts a number that was read wrong, or takes a hint about sales tax for legal advice.

**The product.** It marks values that it is not sure of. Screens, terms and license say that the page counts. Until now, the program called the rate that the customer had entered "right" and said that a supplier charged "too much" tax. Many things can make another rate right, so it now says "your rate". It no longer says that nothing can be changed in the audit trail, but what the check finds.

**Left.** Do not write into offers how many percent are read correctly, unless a test with real invoices of that customer showed it. Owner.

## 12. Parts by others

**What could happen.** Nearly every open source license asks to pass its text along. Who does not can lose the right to use the part.

**The product.** 291 packages on the day of this list, all under licenses that allow selling. Their texts are now in `docs/third-party-licenses.txt` and in the container of the website, which had lost them. The statement that they were all in the containers was wrong and is corrected. Four fonts under the GPL that come with PDF.js stay out of the container. The fonts Red Hat Display and Red Hat Text are under the Open Font License and come from the own server. All icons are from Lucide (ISC). All pictures are drawn in the source code, and there are no photos.

**Left.** Run `node scripts/licenses.mjs` at each release. If you ever deliver finished containers instead of source code, you pass on Debian, Node.js, PostgreSQL and libvips (LGPL) yourself and have to offer what their licenses ask for. Owner.

## 13. Listed companies and their controls

**When it matters.** A company whose shares are registered with the Securities and Exchange Commission has to keep internal controls over its financial reports and say each year whether they work. Approvals in Apex AP can be part of them. Companies that are not listed do not have this duty.

**The product.** Two people for a new bank account, nobody approves what they entered, roles that do not go together are pointed out, and the audit trail shows changes. Somebody who has the database and the key could still write a new trail, and [the design](../design.md) now says so.

**Left.** Test these controls together with the auditors, and give the key to somebody who does not look after the database. Customer. Never write "SOX compliant" or "certified". No software is, and nobody examined this one. Owner.

**Sources.** [17 CFR 240.13a-15](https://www.law.cornell.edu/cfr/text/17/240.13a-15), [SEC release 33-8238](https://www.sec.gov/files/rules/final/33-8238.htm), [18 U.S.C. 1519](https://www.law.cornell.edu/uscode/text/18/1519) about destroying records, and [the rule about incidents](https://www.sec.gov/newsroom/press-releases/2023-139), four business days.

## 14. Records for taxes

**When it matters.** For every company. The Internal Revenue Service wants records for as long as they can matter, in the normal case three years, and up to seven in others. Companies with $10 million or more in assets have to keep the data itself in a form that a computer can read, and not only pictures of it. Somebody who keeps scans instead of paper needs a system that keeps them whole, finds them and shows them legibly.

**The product.** It keeps the page as it arrived with its fingerprint, finds it again, and gives invoices, decisions and the audit trail out as tables. It deletes invoices only after a time that the customer chose, five years at the least. Backups are really restored each week to see whether they work.

**Left.** Keep `MASTER_KEY` safe. Without it, no backup can be read. Ask the tax adviser whether paper may go, and for how long your state wants records. Customer. Nobody examined whether Apex AP fulfills these rules, so do not say that it does. Owner.

**Sources.** [irs.gov, how long to keep records](https://www.irs.gov/businesses/small-businesses-self-employed/how-long-should-i-keep-records), [Rev. Proc. 98-25](https://www.irs.gov/pub/irs-drop/rp-98-25.pdf), [irs.gov, automated records](https://www.irs.gov/node/4437). Rev. Proc. 97-22 about scans was read only in quotes.

## 15. Accessibility

**When it matters.** Apex AP is a tool for employees and not open to the public, so the lawsuits about public websites hardly reach it. But an employer has to make reasonable accommodations for employees with disabilities, and software that they cannot use is a problem for the customer. Federal agencies may buy only what follows Section 508, which means WCAG 2.0, and large companies often ask for a report about it.

**The product.** Every page that was added or changed, the main pages of all seven roles and most of their forms were checked with axe-core 4.14 against WCAG 2.2 A and AA, in light and dark colors, at 390 and 1440 pixels. Nothing is left that it reports. Looking at the screens showed one real fault that is fixed: in the finished build, dark colors put light text on yellow and coral panels. Names of buttons, labels, order with the keyboard and the jump to the content were checked as well.

**Left.** An automatic check finds only a part of all problems. Try it with a screen reader, and with somebody who uses one every day, before you write such a report. Do not write that it fulfills WCAG before. Owner.

**Sources.** [42 U.S.C. 12112(b)(5)](https://www.law.cornell.edu/uscode/text/42/12112), [ada.gov about websites](https://www.ada.gov/resources/web-guidance/), [section508.gov](https://www.section508.gov/manage/laws-and-policies/).

## 16. Electronic approvals

**When it matters.** When somebody disputes an approval. In the United States, a record does not lose its effect because it is electronic, and it belongs to a person if it was their act, which the way of signing in can show. The rules about consent of consumers do not matter here, because nobody here is a consumer.

**The product.** It keeps who decided, when, from which network address, in which step and by which rule. Every change of an approved invoice starts the approval again. Terms of use tell people that their decisions count. Nobody has to tick a box for that.

**Left.** Require codes or the company account for everybody who approves. A password alone is weak proof. Customer.

**Sources.** [15 U.S.C. 7001](https://www.law.cornell.edu/uscode/text/15/7001), [Delaware, as an example of the uniform law](https://delcode.delaware.gov/title6/c012a/index.html), [New York State Technology Law 304](https://www.nysenate.gov/legislation/laws/STT/304), because New York has a law of its own.

## 17. Names of Microsoft and others

**The product.** It names Business Central, Microsoft Entra and Microsoft 365 only to say that it works with them, without their logos. The terms of use say that Microsoft neither sponsors nor approves it.

**Left.** Do not put a Microsoft name or logo into the name of the product, a domain or an advertisement. Do not write "Microsoft partner" or "certified for Business Central". Read the terms for using Microsoft's interfaces, which were not checked here. Owner.

**Source.** [microsoft.com, trademark guidelines](https://www.microsoft.com/en-us/legal/intellectualproperty/trademarks).

## 18. The European Union and the United Kingdom

**When it matters.** As soon as a company there uses it, or people there work with it for such a company. A single user is enough when they work for an establishment there.

**What is missing.** A notice with the legal basis and the right to complain, a basis for data that goes to the United States, and a contract about processing for support. Requests have to be answered within a month, and authorities told within 72 hours. Cookies need no banner there either, for these reasons: signing in needs its cookie, the page says that it stays for up to seven days, and the colors are remembered only when somebody chooses them and with a note beside it.

**Left.** Do not sell there before this is solved, or write into the license that it is only for the United States. Owner.

**Sources.** [GDPR, articles 3](https://gdpr-info.eu/art-3-gdpr/), [12](https://gdpr-info.eu/art-12-gdpr/) and [33](https://gdpr-info.eu/art-33-gdpr/), [Opinion 04/2012 about cookies without consent](https://ec.europa.eu/justice/article-29/documentation/opinion-recommendation/files/2012/wp194_en.pdf), sections 3.2 and 3.6. For the United Kingdom, [Clifford Chance about the changes of February 2026](https://www.cliffordchance.com/insights/resources/blogs/talking-tech/en/articles/2026/02/key-aspects-of-the-data--use-and-access--act-take-effect.html), second-hand.

## 19. Cookies and tracking

**What could happen elsewhere.** Thousands of lawsuits in California say that trackers on websites are wiretaps. Since January 1, 2027, only the attorney general can sue under one of the two sections that were used, but claims about content that goes to others remain.

**The product.** No analytics, no advertising, no chat windows, and no fonts, videos, maps or scripts from other servers. The security policy of the website blocks them. Checked in the code and in the browser: no request goes to another server, and a visitor gets no cookie at all. Three cookies exist, one for signing in, one for ten minutes on the way to a company account, and one for the colors. **A banner is not needed**, and `/cookies` says why.

**Left.** Nothing. If the owner ever makes a public website to sell Apex AP and puts analytics on it, that website needs its own check.

**Source.** [Crowell about SB 690](https://www.crowell.com/en/insights/client-alerts/california-governor-signs-sb-690-limiting-private-right-of-action-under-cipas-pen-register-and-trap-and-trace-provisions), second-hand. The text of the law could not be opened.

## 20. Small things

- **Reviews.** There are none, and no customers, awards or numbers are claimed. Keep it so until they are real. Fake ones are forbidden by [16 CFR Part 465](https://www.law.cornell.edu/cfr/text/16/part-465).
- **Calls to suppliers.** The button said "Record the call", which sounds like a recording. Some states forbid a recording that not everybody agreed to. It now says "Write down the call", and the form says that nothing is recorded.
- **Names in the sample data.** Northfield and its suppliers are invented, and their emails end in `.example`. Companies with similar names may exist, and the routing numbers are valid ones. Show the samples as invented, and never with the name of a real customer.
- **Emails.** Apex AP writes only to people who work with it and to suppliers about their invoices. That is not advertising.
- **Price of a word.** Sizes of servers in the installation guide are now called a place to start and not a promise.

## What could not be confirmed

- The trademark registrations in the register of the trademark office, and whether "Apex AP" itself is taken. The register could not be searched from here.
- The full text of these laws: California SB 690, the page of the attorney general about the California law, Massachusetts 201 CMR 17.03 and 17.04, Rev. Proc. 97-22, and the British Schedule A1 about cookies. Their websites did not answer. They were read in quotes or in summaries of others.
- The laws about breaches and privacy of all other states. Only New York, California and Massachusetts were read for breaches, and California, Virginia, Texas and Colorado for privacy.
- Sales tax on software outside of New York.
- Whether Apex AP is controlled for export. This needs a classification.
- The terms of Microsoft for its interfaces, and the terms of the tools that helped to write the code.
- Anything about a real customer, because there is none yet.
