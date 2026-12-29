<p align="right">
  <a href="README.md">한국어</a> · <b>English</b>
</p>

<p align="center">
  <a href="https://hsutaxi.site"><img src="docs/images/hero.png" alt="Ieobugi — Match with alumni sponsors for Hansung University Student Assembly taxi fares" width="100%"></a>
</p>

<p align="center">
  <a href="https://hsutaxi.site"><b>Visit hsutaxi.site</b></a><br>
  Hansung University Student General Assembly · Mon, Dec 28, 5:00 PM KST · Naksan Hall Gymnasium
</p>

<br>

| Request a Ride | Sponsor a Student | Track Transfer | Carpool Together |
|:---:|:---:|:---:|:---:|
| <img src="docs/images/request.png" alt="Taxi fare request screen" width="200"> | <img src="docs/images/help.png" alt="Sponsor students screen" width="200"> | <img src="docs/images/progress.png" alt="Transfer progress screen" width="200"> | <img src="docs/images/rides.png" alt="Carpool screen" width="200"> |
| Enter your area and<br>estimated fare | Pick a student<br>to support | Track every step<br>at a glance | Share a ride with<br>up to 4 students |

<p align="center"><sub>All names and amounts shown in screenshots are illustrative examples.</sub></p>

## How It Works

**Request** → **Match with Sponsor** → **Take a Taxi** → **Upload Receipt** → **Direct Bank Transfer** → **Confirm Receipt**

- **The platform never holds funds.** Sponsors transfer taxi fares directly to the student's bank account.
- **Bank details are only visible to the matched sponsor.** Once transfer receipt is confirmed, bank details and uploaded photos are immediately blocked from view and deleted.
- **Sponsor real names are never shown on screen.** They appear only as e.g. "Class of '18 Senior Bugi" or "Anonymous Sponsor."

## Key Features

- **Unlimited Sponsorship, Pre-Pledge & Availability Status**: Sponsors have no cap on concurrent matches, and non-alumni supporters can participate as an "Anonymous Sponsor." Supports auto-matching via "Pre-Pledge" and an "Awake / Sleeping" status toggle that notifies matched students when a sponsor is asleep.
- **Carpooling & In-Room Chat**: Up to 4 students heading in the same direction can group up and each request their own share of the fare. Includes real-time in-room chat alongside optional KakaoTalk Open Chat links, plus per-message reporting, member removal, and room closure controls.
- **Receipt Verification & Auto-Confirmation**: Supports three proof types—taxi app receipts, paper receipts, and bank transfers to a carpool friend—with a pre-submission bank account re-confirmation modal and sponsor "Request Receipt/Account Fix" flow. Sends a reminder modal and email if no receipt is uploaded within 1 hour of matching, and automatically confirms transfer receipt 1 hour after a sponsor marks it sent if no issue or report is filed.
- **Non-Transfer & Dispute Safeguards**: Students can switch to "Find Another Sponsor" if no transfer occurs within 3 hours of uploading a receipt. If a transfer is marked sent but not received, students can tap "Not Received" and rematch once after 30 minutes if unresolved.
- **Sponsor Cheers & Student Thank-You Notes**: Displays up to 500 sponsor cheer messages in speech bubbles on the home screen (with swipe and arrow navigation). Students can leave a thank-you note upon confirmation or once afterward (even after auto-confirmation), delivered directly to the sponsor's notifications tab and top bell badge.
- **Inquiry Board, Report Replies & Notifications**: Public and private inquiry replies as well as admin report responses are delivered via the in-app notifications tab, top bell badge, and email.
- **Live Stats & Traffic Resilience**: Shows live counts of waiting students, cumulative matches, completed transfers, and total matched amount on the home page. Under heavy load (429/503), a waiting queue screen preserves form input and retries automatically; signed-in sessions auto-refresh every 20 seconds.
- **Privacy & Anti-Abuse Controls**: Bank account details are encrypted with a dedicated key separate from session secrets and deleted immediately upon confirmation (or blocked after 3 days at most), along with receipts and attendance photos. Limits un-transferred unmatching after viewing bank/receipt info to 3 times, prevents ban evasion via account deletion and re-signup, and enforces a 9.9M KRW platform-wide cap. All remaining records are automatically purged starting January 8, 2027.

## Service Guide

<table>
  <tr><td><b>Students</b></td><td>Sign in with a Hansung Google account (<code>@hansung.ac.kr</code>); Safari or Chrome recommended</td></tr>
  <tr><td><b>Sponsors</b></td><td>Sign in with any Google account (non-alumni shown as "Anonymous Sponsor"; no concurrent match limit)</td></tr>
  <tr><td><b>Fare Limit</b></td><td>Up to 30,000 KRW per ride, once each way (individual share for carpools; 9,900,000 KRW total platform cap)</td></tr>
  <tr><td><b>Eligible Locations</b></td><td>Hansung Univ. Main/Back Gate, Hansung Univ. Station, Changsin Station, and roads between them (no GPS tracking)</td></tr>
  <tr><td><b>Proof Required</b></td><td>Taxi app receipt, paper receipt, or friend transfer proof (return trips, paper receipts, and transfer proofs also require a faceless assembly attendance photo)</td></tr>
  <tr><td><b>Rematch & Auto-Confirm</b></td><td>Find another sponsor after 3h without transfer · Auto-confirm 1h after sent mark (rematch available 30m after reporting "Not Received")</td></tr>
  <tr><td><b>Request Deadline</b></td><td>Tue, Dec 29, 6:00 AM KST (existing requests can still match, rematch, pre-pledge, and upload receipts until the proof deadline)</td></tr>
  <tr><td><b>Receipt Deadline</b></td><td>Wed, Dec 30, 11:59 PM KST</td></tr>
  <tr><td><b>Contact</b></td><td>In-app Inquiry Board (public/private) · Instagram <a href="https://www.instagram.com/hsutaxi">@hsutaxi</a> DM</td></tr>
</table>

> [!NOTE]
> This is an independent student-run project, not affiliated with Hansung University or the Student Council. It does not ask for or condition support on any vote or stance.

## Contributors

<table>
  <tr>
    <td align="center" width="150"><a href="https://github.com/YONGJI04"><img src="https://github.com/YONGJI04.png?size=160" width="72" alt="YONGJI04"><br><b>YONGJI04</b></a><br><sub>Product & Rules<br>Frontend · Live Ops</sub></td>
    <td align="center" width="150"><a href="https://github.com/yeounhyeok"><img src="https://github.com/yeounhyeok.png?size=160" width="72" alt="yeounhyeok"><br><b>yeounhyeok</b></a><br><sub>AWS Infra & CI/CD<br>Traffic & Operations</sub></td>
    <td align="center" width="150"><a href="https://github.com/donghee-ai"><img src="https://github.com/donghee-ai.png?size=160" width="72" alt="donghee-ai"><br><b>donghee-ai</b></a><br><sub>Backend API<br>Security Audit · QA</sub></td>
    <td align="center" width="150"><a href="https://github.com/Se0taeh0"><img src="https://github.com/Se0taeh0.png?size=160" width="72" alt="Se0taeh0"><br><b>Se0taeh0</b></a><br><sub>Encryption & Privacy<br>Features · Support</sub></td>
    <td align="center" width="150"><a href="https://github.com/rkdworn"><img src="https://github.com/rkdworn.png?size=160" width="72" alt="rkdworn"><br><b>rkdworn</b></a><br><sub>Branding & UI Design<br>Instagram Promotion</sub></td>
  </tr>
</table>

<p align="center"><sub>Docs (Korean): <a href="docs/개발-안내.md">Development Guide</a> · <a href="docs/인프라-아키텍처.md">Infrastructure</a> · <a href="docs/개인정보-법률-점검.md">Privacy & Legal Audit</a></sub></p>
