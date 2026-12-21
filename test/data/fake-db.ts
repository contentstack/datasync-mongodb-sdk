/**
 * Fake Db for unit tests. No MongoDB, no network.
 * Collections are arrays. Filters run through sift. Every call is recorded.
 */
import { cloneDeep } from 'lodash'
import sift from 'sift'

export interface ICall {
  collection: string,
  method: string,
  filter?: any,
  sort?: any,
  project?: any,
  limit?: number,
  skip?: number,
  options?: any,
  returned?: number,
}

const applyProjection = (doc, projection) => {
  const copy = cloneDeep(doc)
  if (!projection || typeof projection !== 'object') {
    return copy
  }
  const keys = Object.keys(projection)
  const include = keys.filter((k) => projection[k] === 1 && k !== '_id')
  if (include.length) {
    const out: any = {}
    include.forEach((k) => {
      if (copy.hasOwnProperty(k)) {
        out[k] = copy[k]
      }
    })
    return out
  }
  keys.forEach((k) => {
    if (projection[k] === 0) {
      delete copy[k]
    }
  })
  return copy
}

export interface IFakeOptions {
  // stop a runaway loop (a query that never ends on old code)
  maxCalls?: number,
  // the driver refuses $where, $near and $nearSphere in countDocuments (it runs an aggregation)
  rejectCountOperators?: boolean,
  // a driver without the deprecated Collection.count
  noCount?: boolean,
}

const COUNT_REFUSED = /"\$(where|near|nearSphere)"/

export class FakeDb {
  public calls: ICall[] = []
  public data: { [name: string]: any[] } = {}
  private readonly opts: IFakeOptions

  constructor(data: { [name: string]: any[] } = {}, opts: IFakeOptions = {}) {
    this.data = cloneDeep(data)
    this.opts = { maxCalls: 300, rejectCountOperators: true, ...opts }
  }

  public collection(name: string) {
    const db = this
    const rows = () => db.data[name] || []
    const log = (call: ICall) => {
      db.calls.push(call)
      if (db.calls.length > db.opts.maxCalls) {
        throw new Error('FakeDb call cap reached: the query does not end')
      }
      return call
    }

    return {
      find(filter: any = {}, options?: any) {
        const call = log({ collection: name, method: 'find', filter, options })
        let sortSpec
        let projection
        let lim
        let skp
        const cursor: any = {
          limit(n) { lim = n; call.limit = n; return cursor },
          project(p) { projection = p; call.project = p; return cursor },
          skip(n) { skp = n; call.skip = n; return cursor },
          sort(s) { sortSpec = s; call.sort = s; return cursor },
          toArray() {
            let out
            try {
              out = rows().filter(sift(filter))
            } catch (error) {
              // a real driver returns a rejected promise for a server side error
              return Promise.reject(error)
            }
            if (sortSpec) {
              const key = Object.keys(sortSpec)[0]
              const dir = sortSpec[key]
              out = out.slice().sort((a, b) => (a[key] > b[key] ? 1 : a[key] < b[key] ? -1 : 0) * dir)
            }
            if (typeof skp === 'number') {
              out = out.slice(skp)
            }
            if (typeof lim === 'number' && lim > 0) {
              out = out.slice(0, lim)
            }
            call.returned = out.length

            return Promise.resolve(out.map((d) => applyProjection(d, projection)))
          },
        }
        return cursor
      },
      findOne(filter: any = {}, options: any = {}) {
        log({ collection: name, method: 'findOne', filter, options })
        const doc = rows().find(sift(filter))
        return Promise.resolve(doc ? applyProjection(doc, options.projection) : null)
      },
      countDocuments(filter: any = {}, options?: any) {
        log({ collection: name, method: 'countDocuments', filter, options })
        if (db.opts.rejectCountOperators && COUNT_REFUSED.test(JSON.stringify(filter))) {
          return Promise.reject(new Error('$where, $near, and $nearSphere are not allowed in this context'))
        }
        return Promise.resolve(rows().filter(sift(filter)).length)
      },
      ...(db.opts.noCount ? {} : {
        count(filter: any = {}, options?: any) {
          log({ collection: name, method: 'count', filter, options })
          return Promise.resolve(rows().filter(sift(filter)).length)
        },
      }),
    }
  }

  public findCalls(collection?: string, method = 'find') {
    return this.calls.filter((c) => c.method === method && (!collection || c.collection === collection))
  }
}
