// The invented Wordbill app: an invoice from a job's word count.
export function invoiceTotal(job, client) {
  const words = job.sourceWords;
  const amount = words * client.perWordRate;
  return Math.max(amount, client.minimumFee);
}

export const LABELS = {
  total: 'Total due',
  words: 'Source words',
};
