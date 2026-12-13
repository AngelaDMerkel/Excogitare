/** Stable maximum priority queue for seeded terrain growth. */
export class Frontier {
  private items: Array<{ index: number; value: number }> = [];
  get size() { return this.items.length; }
  private before(a: { index: number; value: number }, b: { index: number; value: number }) {
    return a.value > b.value || a.value === b.value && a.index < b.index;
  }
  push(index: number, value: number) {
    const item = { index, value };
    let i = this.items.length;
    this.items.push(item);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.before(this.items[parent], item)) break;
      this.items[i] = this.items[parent]; i = parent;
    }
    this.items[i] = item;
  }
  pop() {
    const first = this.items[0], last = this.items.pop()!;
    if (!this.items.length) return first;
    let i = 0;
    while (i * 2 + 1 < this.items.length) {
      let child = i * 2 + 1;
      if (child + 1 < this.items.length && this.before(this.items[child + 1], this.items[child])) child++;
      if (this.before(last, this.items[child])) break;
      this.items[i] = this.items[child]; i = child;
    }
    this.items[i] = last;
    return first;
  }
}
