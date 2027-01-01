/** What an amount at the foot of an invoice stands for. */
export type Role =
  | 'subtotal'
  | 'discount'
  | 'freight'
  | 'fee'
  | 'tax'
  | 'total'
  | 'due'
  | 'paid'
  | 'previous'
  /** Sums of one page only. */
  | 'page'
  /** Looks like a total and is not one, such as total hours. */
  | 'ignore';

const ROLES: [Role, RegExp][] = [
  ['page', /^(?:page (?:sub ?)?total|(?:sub ?)?total (?:for |of )?(?:this )?page|(?:balance |total |amount )?(?:carried|brought) forward(?: .*)?|(?:sub ?total|total) (?:carried|brought) .*)$/],
  ['ignore', /^(?:total|sub ?total) (?:hours|hrs|qty|quantity|units|pieces|pcs|cases|cartons|ctns|weight|wt|lbs|pounds|gallons|tons|yards|pages|items|lines|pallets|skids|cubes?|savings|miles|days|shipped|ordered)(?: .*)?$/],
  ['ignore', /^(?:you (?:have )?saved?|your savings|savings|credit limit|minimum (?:payment|due)|late (?:fee|charge) .*|(?:amount|balance|total)(?: due)? (?:if paid |after |by )(?:after |by |before )?.*|if paid (?:by|after|within) .*|interest rate|non ?taxable(?: .*)?|taxable(?: .*)?|tax(?:able)? (?:base|basis|rate)|tax ?rate.*|exempt(?: .*)?|(?:ytd|year to date) .*|amount enclosed|payment enclosed|enclosed|amount remitted|check amount|contract (?:sum|amount|total|price).*|retainage .*|current|(?:1|31|61|91|over|0) ?\d+ days|past due .* days|(?:tax|sales tax) (?:id|license|permit|number|no|#).*)$/],
  ['previous', /^(?:previous|prior|past due|last|beginning|opening|old|outstanding)(?: account| statement| bill| invoice| unpaid)?(?: balance| amount| charges?| bill)?(?: due| forward)?$|^(?:balance|amount) (?:forward|past due|from (?:last|previous) .*)$|^unpaid (?:previous )?(?:balance|charges)$/],
  ['paid', /^(?:less:? ?|minus )?(?:amount |total |customer )?(?:payments?|paid|deposits?|prepaid|prepayments?|retainer|credits? applied|down ?payment|advance)(?: ?(?:\/|and|&) ?(?:credits?|adjustments?|deposits?))?(?: (?:received|applied|made|paid|to date|amount|credit|on account|already paid|thank you|on .*|by .*|- .*|.* \d+))?(?: thank you)?$/],
  ['due', /^(?:total |net |current |new |amount |remaining |unpaid |invoice |outstanding )?(?:balance|amount|amt|total)(?: now| still| currently)? (?:due|owed|owing|payable|outstanding|remaining|open)(?: (?:now|upon receipt|on receipt|usd|us|in us dollars|this invoice|on this invoice|from you|by .*|on .*|us dollars|in usd|today|at this time))*$|^(?:please )?(?:pay|remit)(?: this| the)?(?: total| full)?(?: amount)?(?: due)?$|^(?:total|net|now) due(?: .*)?$|^(?:total )?(?:account |new |ending |closing |current )?balance$|^due$|^pay this amount now$|^total amount now due$|^total account balance$|^(?:total )?(?:amount )?to (?:pay|be paid)$|^you (?:owe|pay)$|^we have charged .*$|^amount to remit$/],
  ['subtotal', /^(?:invoice |merchandise |mdse |merch |product |products |goods |taxable |item |items |net |order |parts |labor |service |services |material |materials |line |lines |total )*(?:sub ?-?total|sub tot|subtot)(?: .*)?$|^(?:total )?(?:merchandise|mdse|merch|goods|products?|materials?|parts|labor|rentals?|materials? and labor|labor and (?:parts|materials?)|parts and labor|net sales?|net sales? amount|sales? amount|gross(?: amount| sales?)?|line items?|lines?|items?)(?: total| amount| value)?$|^(?:total|amount) (?:before|excluding|excl|w\/o|without|ex|net of) (?:sales |any )?(?:tax|taxes|vat|freight|shipping|tax .*|taxes .*)$|^total (?:net|pre ?tax|net amount|merchandise|services|labor|parts|materials?|items|line items)$|^net (?:total|amount|invoice|price)$|^pre ?tax (?:total|amount)$|^(?:total )?(?:current )?(?:services|fees|professional fees|fees for services|total fees|total professional services)$|^(?:sale|order) total before tax$|^sum(?: total)?$/],
  ['discount', /^(?:less:? ?|minus |your |customer |trade |volume |cash |special |early pay(?:ment)? |prompt pay(?:ment)? |contract |loyalty |promo(?:tional)? |total |quantity |order |account |net |term |terms )*(?:discounts?|disc|rebate|allowance|promotion|courtesy credit|savings)(?: ?(?:amount|amt|applied|given|total|\(?\d.*|of .*|for .*|%.*|@.*|- .*|taken))*$|^\d[\d.]* ?% (?:[a-z]+ ){0,2}(?:discount|disc|off)(?: .*)?$/],
  ['freight', /^(?:[a-z]+ ?\/ ?)?(?:estimated |total |outbound |plus |truck |ups |fedex |usps |ltl |ground |prepaid |add |add:? |actual |local |standard |us |expedited |jobsite )*(?:freight|shipping|delivery|postage|shipment|shpg|shp|shpng|frght|dlvry|s&h|s & h|s\/h|sh & hndl|transportation|frt|ship|cartage|carriage|courier|trucking|drayage|haul|hauling)(?: ?(?:&|and|\/|\+) ?(?:handling|pick ?up|hndlg|handlg|hndl|hndling|freight|shipping|delivery|insurance|postage|hand|hdlg|hdl|hand|handle))?(?: ?(?:charges?|fees?|costs?|amount|amt|out|in|total|prepaid|collect|chg|chgs|ppd|prepd|and add|& add|allowance|ups|ground|fedex|ups ground|fedex ground|via .*|\(.*|ppd ?& ?add|prepaid & add|prepaid and added))*$/],
  ['freight', /^(?:ups|fedex|usps|dhl|fed ex)(?: (?:ground|freight|air|express|next day|2nd day|2 day|overnight|priority|collect|charges?))*$/],
  ['tax', /^(?:[a-z]{2,14}(?:\/[a-z]{2,8})? |\d[\d.]* ?% |& |\/ )*(?:tax|taxes|salestax|hst|gst|pst|vat)(?: ?(?:amount|amt|due|total|collected|charges?|on .*|for .*|\(?@? ?\d.*|@.*|[a-z]{2}|[a-z]{2} .*|- .*|[a-z]+ (?:county|city|state).*|%.*|exempt.*|at .*|rate .*))*$/],
  ['fee', /^(?:total |plus |add |ground |regulatory |federal |state )*(?:handling|fuel|fuel surcharge|energy|environmental|environment|enviro|surcharge|hazmat|hazardous material|haz mat|misc|miscellaneous|other|service|convenience|processing|admin|administrative|administration|pallet|core|restocking|restock|credit card|card|minimum order|small order|cutting|setup|set up|set-up|rush|disposal|cleaning|trip|insurance|tip|gratuity|tariff|palletization|damage waiver|ldw|delivery fuel|recovery|e911|universal service|usf|franchise|late|finance|labor|equipment|permit|bond|supplies|shop supplies|packaging|packing|container|drum|cylinder|bottle|energy recovery|regulatory|regulatory recovery|waste|documentation|crv|redemption|recycling|lumper|tire|assembly|installation|install|inspection|testing|certification|energy and service|service and energy)(?: ?(?:&|and|\/) ?[a-z]+)?(?: ?(?:charges?|fees?|funds?|surcharges?|costs?|deposits?|amount|recovery|waste fee|handling|chg|adjustment|supplies|@.*|\(.*|\d.*))*$|^(?:charges?|fees?|other charges|adjustments?|rounding)$/],
  ['total', /^(?:grand |invoice |inv |bill |gross |net |order |sales? |final |overall |full |credit |credit memo |new |current |estimated |your |document |job |ticket |progress )*total(?: ?(?:amount|amt|invoice|inv|invoice amount|invoice value|charges?|this invoice|for this invoice|of this invoice|this bill|price|sale|bill|credit|credit amount|cost|current charges|new charges|current amount|payable|usd|us|us dollars|us funds|in usd|dollars|value|including .*|incl .*|inc .*|with tax.*|with .*|\(.*|sales|order|amount due|credit due|for .*|fees and .*|refund|now|net \d+|of invoice))*$|^(?:invoice|inv|bill|credit|credit memo|net invoice|gross invoice) (?:amount|amt|value|total)(?: .*)?$|^(?:new|current|total current|total new|this month s?) (?:charges?|activity|billing|amount)(?: .*)?$|^amount (?:of (?:this )?(?:invoice|credit|bill)|billed|credited|invoiced|this invoice)$|^totals?$|^amount$|^credit due(?: .*)?$|^refund(?: .*)?$/],
];

/** Reads the words in front of an amount, already in lower case and without punctuation. What people taught comes first. */
export function roleOf(phrase: string, taught?: ReadonlyMap<string, Role>): Role | null {
  const learned = taught?.get(phrase);
  if (learned) return learned;
  const text = phrase
    .replace(/\b(?:usd|us\$)\b/g, '')
    .replace(/(?:^| )[#%&/@]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!/[a-z]{3}|s ?[&/] ?h/.test(text) || text.length > 60) return null;
  if (/^(?:grand |invoice )?(?:total|amount)(?: amount)?(?: due)? (?:incl|including|inc|with) (?:all )?(?:sales )?tax(?:es)?$/.test(text)) return 'total';
  for (const [role, pattern] of ROLES) if (pattern.test(text)) return role;
  // "Rental total" and "Total monthly charges" sum up a part of the invoice.
  return /^(?:[a-z]+ ){1,3}(?:sub ?)?total$|^total (?:[a-z]+ ?){1,4}$/.test(text) ? 'subtotal' : null;
}

/** How clearly the words name the total of this invoice. */
export function totalStrength(phrase: string): number {
  if (/^(?:grand|invoice|final) total|^total (?:invoice|this invoice|for this invoice|amount due|due)|^invoice amount/.test(phrase)) return 1;
  if (/^total\b/.test(phrase) || /total$/.test(phrase)) return 0.97;
  return 0.93;
}
