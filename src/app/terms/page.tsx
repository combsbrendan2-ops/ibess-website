import type { Metadata } from 'next';
import LegalPage from '@/components/legal/LegalPage';
import { SITE } from '@/lib/site';
import ContactEmail from '@/components/legal/ContactEmail';

export const metadata: Metadata = {
  title: 'Terms of use',
  description: `The terms for using the ${SITE.name} website and member hub.`,
};

export default function TermsPage() {
  return (
    <LegalPage title="Terms of use">
      <p>
        These terms govern your use of the {SITE.fullName} website. By using the site, you agree to them. If you do
        not agree, please do not use the site.
      </p>

      <h2>Who can use the member area</h2>
      <p>
        The member hub is for people on the IBE cohort roster and for board members. Sign-in is limited to Google
        accounts on the roster. Access is personal. Do not share your account, and do not sign in on someone else’s
        behalf.
      </p>
      <p>
        Access can be removed at any time. The roster may change, and people who leave the cohort may lose access.
      </p>

      <h2>Acceptable use</h2>
      <p>You agree not to:</p>
      <ul>
        <li>Use someone else’s identity or account, or misrepresent who you are on an application or in an election.</li>
        <li>Try to vote more than once, vote on someone else’s behalf, or otherwise interfere with an election.</li>
        <li>Submit false or misleading information, including on membership applications and candidate statements.</li>
        <li>Probe, scan, overload, or attempt to gain access to the site, its data, or other users’ information.</li>
        <li>Use the site to harass, threaten, or harm anyone, or to send unsolicited messages.</li>
        <li>Copy, scrape, or resell information from the site, including roster or election data.</li>
      </ul>
      <p>We may suspend or remove access if we believe you have broken these terms.</p>

      <h2>Elections and board roles</h2>
      <p>
        Board elections are run by the executive board and admins under the society’s own rules. Candidate statements
        and names shown on the site are your responsibility. Vote results are official only as the society reports
        them. Board members who manage the roster, applications, or elections must act in good faith and keep the
        personal information they see confidential.
      </p>

      <h2>Your content</h2>
      <p>
        You keep the rights to what you submit, such as application details and candidate statements. You give the
        society permission to store and display that content as needed to run the site and its elections. You are
        responsible for making sure it is accurate and that you have the right to share it.
      </p>

      <h2>Intellectual property</h2>
      <p>
        The site’s design, text, and code belong to {SITE.name} or its contributors, unless noted otherwise. You may
        view and use the site for its intended purpose. You may not reuse its branding without permission.
      </p>

      <h2>Third-party services</h2>
      <p>
        Sign-in is provided by Google, and the site is hosted and stored with third-party providers. Their own terms and
        policies also apply to your use of their services.
      </p>

      <h2>Availability and disclaimers</h2>
      <p>
        The site is provided “as is” and “as available.” We do not promise that it will always be available, error
        free, or secure. We may change, pause, or stop any part of the site at any time.
      </p>

      <h2>Limitation of liability</h2>
      <p>
        To the fullest extent the law allows, {SITE.name}, its board members, and its contributors are not liable for
        indirect or consequential losses, or for any loss of data, arising from your use of the site. Because the site is
        provided free of charge, our total liability for any claim relating to it is limited to zero dollars.
      </p>

      <h2>Governing law</h2>
      <p>
        These terms are governed by the laws of the State of Michigan, United States, without regard to conflict of law
        rules. Disputes will be brought in the state or federal courts located in Michigan.
      </p>

      <h2>Changes to these terms</h2>
      <p>
        We may update these terms. When we do, we will change the date at the top of the page. Continuing to use the
        site after a change means you accept the updated terms.
      </p>

      <h2>Contact</h2>
      <p>
        Questions about these terms? Contact <ContactEmail />.
      </p>
    </LegalPage>
  );
}
