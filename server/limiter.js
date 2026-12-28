/** Exécute au plus « active » tâches à la fois ; au plus « waiting » attendent leur tour, les suivantes sont refusées. */
export function createLimiter({ active, waiting, refusal }) {
  const queue = [];
  let running = 0;
  return async (task) => {
    if (running < active) running++;
    else if (queue.length >= waiting) throw refusal();
    else await new Promise((start) => queue.push(start)); // la place est transmise par la tâche qui finit
    try { return await task(); } finally {
      if (queue.length) queue.shift()(); else running--;
    }
  };
}
