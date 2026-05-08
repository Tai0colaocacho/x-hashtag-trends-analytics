/**
 * Count-Min Sketch — Cấu trúc dữ liệu xác suất
 * P(f̂(x) - f(x) > ε·N) ≤ δ
 * w = ⌈e/ε⌉    d = ⌈ln(1/δ)⌉
 */
'use strict';

class CountMinSketch {
  constructor(epsilon = 0.005, delta = 0.01) {
    this.epsilon = epsilon;
    this.delta   = delta;
    this.width   = Math.ceil(Math.E / epsilon);
    this.depth   = Math.ceil(Math.log(1 / delta));
    this.table   = new Int32Array(this.depth * this.width);
    this.seeds   = this._generateSeeds(this.depth);
    this.totalInserted = 0;
    this.memoryBytes   = this.depth * this.width * 4;
  }

  _generateSeeds(depth) {
    const primes = [31,37,41,43,47,53,59,61,67,71,73,79,83,89,97,101,103,107,109,113];
    return Array.from({length:depth},(_,i)=>({
      a:primes[i*2], b:primes[i*2+1]
    }));
  }

  _hash(key, row) {
    const {a,b} = this.seeds[row];
    let h = b;
    for (let i=0; i<key.length; i++) {
      h = (Math.imul(h,a) + key.charCodeAt(i)) >>> 0;
    }
    return ((h % this.width) + this.width) % this.width;
  }

  update(key, count=1) {
    for (let r=0; r<this.depth; r++)
      this.table[r*this.width + this._hash(key,r)] += count;
    this.totalInserted += count;
  }

  query(key) {
    let min=Infinity;
    for (let r=0; r<this.depth; r++) {
      const v = this.table[r*this.width + this._hash(key,r)];
      if (v<min) min=v;
    }
    return min===Infinity ? 0 : min;
  }

  topK(candidates, K=5) {
    return candidates
      .map(k=>({hashtag:k, approxCount:this.query(k)}))
      .sort((a,b)=>b.approxCount-a.approxCount)
      .slice(0,K);
  }

  theoreticalErrorBound() {
    return Math.ceil(this.epsilon * this.totalInserted);
  }

  memoryStats() {
    const bytes = this.depth * this.width * 4;
    return {
      bytes, kb:(bytes/1024).toFixed(2), mb:(bytes/1024/1024).toFixed(4),
      withinLimit: bytes < 1024*1024,
      width:this.width, depth:this.depth
    };
  }

  reset() { this.table.fill(0); this.totalInserted=0; }

  toJSON() {
    return {
      width:this.width, depth:this.depth,
      epsilon:this.epsilon, delta:this.delta,
      totalInserted:this.totalInserted,
      memoryStats:this.memoryStats(),
      theoreticalError:this.theoreticalErrorBound()
    };
  }
}

module.exports = CountMinSketch;
