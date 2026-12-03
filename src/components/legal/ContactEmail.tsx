import { SITE } from '@/lib/site';

/** The contact address as a mailto link, or the board's name until an address is set. */
export default function ContactEmail() {
  return SITE.contactEmail ? (
    <a href={`mailto:${SITE.contactEmail}`}>{SITE.contactEmail}</a>
  ) : (
    <>the IBESS executive board</>
  );
}
