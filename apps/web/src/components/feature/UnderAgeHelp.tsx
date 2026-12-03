import { BadgeCheck, CalendarClock, LifeBuoy, PiggyBank, TrendingUp, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { AnikaInsightCard } from '../common/AnikaInsightCard';
import { MIN_APPLICANT_AGE } from '../../data/assessmentReference';
import { UNDER_AGE_LABEL } from '../../validations/screenRequirements';
import { birthdayAt, longDate } from '../../utils/dates';
import type { DateLike } from '../../types/journey';
import './UnderAgeHelp.css';

export interface UnderAgeHelpProps {
  /** Their date of birth when we have it (Your profile): shows the date they turn 18. */
  dob?: DateLike;
  /** Eligibility: the "I'm 18 or older" statement isn't ticked. Profile: the date of birth is under 18. */
  from: 'eligibility' | 'profile';
}

interface Tip { icon: LucideIcon; title: string; body: ReactNode }

/**
 * Anika's suggestions for someone under 18 (applicants must be 18 or older). Never a silent block:
 * Continue stays blocked with a clear reason, and this says what they can do instead. It never suggests
 * putting someone under 18 on a loan or giving a different date of birth.
 */
export function UnderAgeHelp({ dob, from }: UnderAgeHelpProps) {
  const turns = longDate(birthdayAt(dob, MIN_APPLICANT_AGE));
  const tips: Tip[] = [
    {
      icon: CalendarClock,
      title: `Apply when you turn ${MIN_APPLICANT_AGE}`,
      body: turns
        ? <>You can apply from <strong>{turns}</strong>, when you turn {MIN_APPLICANT_AGE}. I'll be happy to help you then.</>
        : `You can apply once you turn ${MIN_APPLICANT_AGE}. I'll be happy to help you then.`,
    },
    {
      icon: PiggyBank,
      title: 'Start saving now',
      body: 'Putting a little aside from each pay builds a deposit. A deposit means you borrow less, and a savings record shows lenders you manage money well.',
    },
    {
      icon: TrendingUp,
      title: 'Build a steady income history',
      body: "Lenders like to see regular pay from a job you've had for a while. Keeping your payslips helps when you apply.",
    },
    {
      icon: Users,
      title: 'A parent or guardian could apply',
      body: `They could apply in their own name, but only if they'll be the borrower and can comfortably afford the repayments. The loan would be theirs, and someone under ${MIN_APPLICANT_AGE} can't be added to it.`,
    },
    {
      icon: BadgeCheck,
      title: 'Use your real date of birth',
      body: from === 'profile'
        ? "If the date above isn't right, correct it. Lenders check your date of birth against your ID."
        : 'Lenders check your date of birth against your ID, so it always needs to be correct.',
    },
    {
      icon: LifeBuoy,
      title: 'Free money help',
      body: (
        <>
          The National Debt Helpline offers free, confidential financial counselling on <a href="tel:1800007007">1800 007 007</a>.
          {' '}Moneysmart, the Australian Government's money website, has free budgeting and saving tools at{' '}
          <a href="https://moneysmart.gov.au" target="_blank" rel="noopener noreferrer">moneysmart.gov.au</a>.
        </>
      ),
    },
  ];
  const message = from === 'profile'
    ? `Your date of birth shows you're under ${MIN_APPLICANT_AGE}. Lenders can only lend to people who are ${MIN_APPLICANT_AGE} or older, so I can't send your application yet. Here's what you can do now.`
    : `You haven't ticked I'm ${MIN_APPLICANT_AGE} or older. If you're under ${MIN_APPLICANT_AGE}, I can't send an application for you yet, because lenders can only lend to people who are ${MIN_APPLICANT_AGE} or older. Here's what you can do now.`;
  return (
    <AnikaInsightCard
      variant="warning"
      title={UNDER_AGE_LABEL}
      message={message}
      className="under-age-help"
      aria-label="Anika's suggestions if you're under 18"
      summary={from === 'eligibility' ? `If you're ${MIN_APPLICANT_AGE} or older, tick I'm ${MIN_APPLICANT_AGE} or older above to continue.` : undefined}
    >
      <ul className="uah-tips">
        {tips.map(({ icon: Ico, title, body }) => (
          <li key={title} className="uah-tip">
            <span className="uah-ico" aria-hidden="true"><Ico size={15} strokeWidth={2} /></span>
            <span className="uah-text"><strong className="uah-title">{title}</strong><span className="uah-body">{body}</span></span>
          </li>
        ))}
      </ul>
    </AnikaInsightCard>
  );
}
