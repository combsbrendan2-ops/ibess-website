import type { Metadata } from 'next';
import LegalPage from '@/components/legal/LegalPage';
import { SITE } from '@/lib/site';
import ContactEmail from '@/components/legal/ContactEmail';

export const metadata: Metadata = {
  title: 'Privacy policy',
  description: `How ${SITE.name} collects, uses, and protects personal information.`,
};

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy">
      <p>
        {SITE.fullName} (“{SITE.name}”, “we”, “us”) runs this website for the Integrated Business and Engineering
        cohort at the University of Michigan. This policy explains what personal information the site collects, why,
        and what choices you have. It applies only to this website.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>
          <strong>Google account details</strong> when you sign in: your name, email address, profile picture, and
          Google account identifier. We receive these from Google when you sign in. We do not receive your Google
          password.
        </li>
        <li>
          <strong>Cohort roster</strong>: the names and email addresses that the executive board adds so that people
          can sign in as members.
        </li>
        <li>
          <strong>Membership applications</strong>: if you apply to join, your first name, last name, and email
          address, along with whether your application is pending, approved, or denied.
        </li>
        <li>
          <strong>Elections</strong>: if you run for a board position, your name, email address, and written
          statement. If you vote, the server records your email address and your choice. Ballots are private. The
          site only shows totals and your own vote.
        </li>
        <li>
          <strong>Admin activity</strong>: when a board member changes the roster, applications, elections, or roles,
          we record who made the change, what they changed, and when, so that changes can be reviewed.
        </li>
        <li>
          <strong>Session cookie</strong>: a cookie that keeps you signed in. It is needed for the member area to work.
          We do not use advertising, tracking, or analytics cookies, and we do not use third-party analytics tools.
        </li>
      </ul>
      <p>
        We do not knowingly collect information from anyone under 18. We do not collect payment information, and we
        do not sell or rent personal information.
      </p>

      <h2>How we use it</h2>
      <ul>
        <li>To let approved cohort members sign in and use the member hub.</li>
        <li>To review membership applications and manage the cohort roster.</li>
        <li>To run board elections, including showing candidates, accepting votes, and reporting totals.</li>
        <li>To keep a record of administrative changes and to protect the site from abuse.</li>
      </ul>

      <h2>Who can see it</h2>
      <ul>
        <li>
          <strong>Members</strong> can see their own account and, after an election closes, the vote totals.
        </li>
        <li>
          <strong>Executive board and admins</strong> can see the roster, applications, candidates, and audit records
          needed to run the society. Admins can also see live vote totals while an election is open.
        </li>
        <li>
          <strong>Service providers</strong> that host the site and store its data: Supabase (database), Vercel
          (hosting), and Google (sign-in). They process data only to run the service for us.
        </li>
      </ul>
      <p>
        We may disclose information if the law requires it or to protect the rights and safety of the society and its
        members.
      </p>

      <h2>How long we keep it</h2>
      <p>
        Account and roster information is kept while you are in the cohort or need access to the member hub. Denied or
        withdrawn applications and past elections may be kept for the society’s records. Audit records are kept so
        that board decisions can be reviewed. You can ask us to delete your information at any time, as described
        below, unless we need to keep it for a legitimate reason, such as an audit record of a board decision.
      </p>

      <h2>Security</h2>
      <p>
        Sign-in uses Google. Access to the database is restricted to the server, and every administrative action is
        checked against the signed-in person’s roles. No system is perfectly secure, so we cannot guarantee absolute
        security. If we learn of a breach that affects your information, we will tell you as the law requires.
      </p>

      <h2>Your choices</h2>
      <ul>
        <li>Ask what information we hold about you.</li>
        <li>Ask us to correct information that is wrong.</li>
        <li>Ask us to delete your account or application information.</li>
        <li>Sign out at any time from the header to end your session.</li>
      </ul>
      <p>
        To make a request, contact <ContactEmail /> from the address
        you use with the site. We will respond within a reasonable time.
      </p>

      <h2>Changes to this policy</h2>
      <p>
        We may update this policy. When we do, we will change the date at the top of the page. If a change is
        significant, we will tell members through the site or by email.
      </p>
    </LegalPage>
  );
}
