export const money = (amount) => new Intl.NumberFormat('en-KE', {
  style: 'currency', currency: 'KES', maximumFractionDigits: 2,
}).format(amount);

export const today = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

export function addDays(date, count) {
  const next = new Date(date + 'T12:00:00Z');
  next.setUTCDate(next.getUTCDate() + count);
  return next.toISOString().slice(0, 10);
}

export const relativeDay = (count) => addDays(today(), count);
export const formatDay = (date, options = { day: 'numeric', month: 'short' }) => date
  ? new Intl.DateTimeFormat('en-KE', { timeZone: 'UTC', ...options }).format(new Date(date + 'T12:00:00Z'))
  : 'Date to agree';

export const showTime = (time) => {
  const [hour, minute] = time.split(':');
  return (Number(hour) % 12 || 12) + ':' + minute + (Number(hour) >= 12 ? ' pm' : ' am');
};

export const kindNames = {
  commission: 'Custom piece', fitting: 'Fitting', modelling: 'Modelling',
  events: 'Event', collaboration: 'Collaboration', order: 'Shop order',
};

export const stages = {
  new: 'New', quoted: 'Quote ready', accepted: 'Deposit due',
  confirmed: 'Confirmed', closed: 'Closed',
};

export const services = {
  commission: ['Request a custom piece', 'Tell Karimi what you have in mind.'],
  fitting: ['Ask for a fitting', 'Tell us about your piece and the date you have in mind.'],
  modelling: ['Book Karimi for a shoot', 'Share the campaign, location and how the images will be used.'],
  events: ['Book Karimi for an event', 'Tell us about the event, venue and the role you have in mind.'],
  collaboration: ['Start a collaboration', 'Share the concept and what you’d like to make together.'],
  order: ['Request this piece', 'Leave your details and we’ll arrange the next step.'],
};

export const projectsByKind = {
  commission: ['Agree measurements', 'Prepare materials', 'Make the piece', 'Complete the fitting', 'Finish and hand over'],
  fitting: ['Confirm what to adjust', 'Complete the fitting', 'Share follow-up'],
  modelling: ['Agree usage and deliverables', 'Send the call sheet', 'Complete the shoot', 'Approve final images'],
  events: ['Confirm venue and scope', 'Agree the run of show', 'Deliver the event', 'Send follow-up'],
  collaboration: ['Agree the creative brief', 'Confirm roles', 'Produce the work', 'Approve and deliver'],
  order: ['Confirm the piece and sizing', 'Prepare for pickup or delivery', 'Hand over the piece'],
};

export const photoOptions = {
  yellow: 'Yellow crochet',
  black: 'Black silhouette',
  bloom: 'Fuchsia headpiece',
  hero: 'Black look with draped fabric',
  amber: 'Amber look with flowing fabric',
  scarlet: 'Scarlet crochet',
  noir: 'Beaded evening look',
};

export const slots = ['10:00', '10:30', '11:00', '11:30', '14:00', '14:30', '15:00', '15:30'];

export const defaultHomepage = {
  heroFirst: 'Made to be', heroSecond: 'remembered.',
  heroText: 'Handmade fashion, bold silhouettes and pieces made just for you.',
};

export const collectionPath = '/collections/atelier';
export const publicLookPath = (id) => '/looks/' + encodeURIComponent(id.toLowerCase());

export const defaultLooks = [
  { id:'yellow', title:'The Yellow Edit', kind:'commission', image:'yellow', alt:'Yellow and midnight crochet with a lace-up skirt', status:'published',
    description:'Golden ribbing, lace-up detail and a midnight ruffle. A closer look at what a few good stitches can do.', revision:0 },
  { id:'black', title:'The Black Statement', kind:'archive', image:'black', alt:'A sculptural black outfit with long drapes', status:'published',
    description:'A sculptural silhouette in black, with long drapes that move with the wearer.', revision:0 },
  { id:'bloom', title:'Electric Bloom', kind:'archive', image:'bloom', alt:'A bright pink crochet headpiece with a floral detail', status:'published',
    description:'A hot-pink crochet headpiece with an embroidered flower and a bold point of view.', revision:0 },
  { id:'scarlet', title:'Scarlet Sculpture', kind:'archive', image:'scarlet', alt:'Red crochet fashioned into a sculptural headpiece', status:'draft',
    description:'Sculptural rosettes in a richly saturated red.', revision:0 },
];

export const appointmentTypes = {
  commission: {name:'fitting', duration:30},
  fitting: {name:'fitting', duration:30},
  modelling: {name:'shoot', duration:120},
  events: {name:'event', duration:120},
  collaboration: {name:'session', duration:60},
};

export const minuteOfDay = (clock) => {
  const [hour, minute] = clock.split(':').map(Number);
  return hour * 60 + minute;
};

export const durations = [30,60,90,120,180,240,360];
