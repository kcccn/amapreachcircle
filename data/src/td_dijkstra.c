/* Native -O3 time-dependent BPR Dijkstra for commute_engine v4.
 * Compile: gcc -O3 -shared -o td_dijkstra.dll td_dijkstra.c -lm
 */
#include <math.h>
#include <stdint.h>
#include <stdlib.h>

typedef struct {
    double dist;
    int32_t node;
} HeapItem;

static inline void heap_push(HeapItem *h, int32_t *size, double d, int32_t node) {
    int32_t i = (*size)++;
    while (i > 0) {
        int32_t p = (i - 1) >> 1;
        if (h[p].dist <= d) break;
        h[i] = h[p];
        i = p;
    }
    h[i].dist = d;
    h[i].node = node;
}

static inline HeapItem heap_pop(HeapItem *h, int32_t *size) {
    HeapItem top = h[0];
    int32_t n = --(*size);
    if (n > 0) {
        HeapItem last = h[n];
        int32_t i = 0;
        while (1) {
            int32_t l = (i << 1) + 1;
            if (l >= n) break;
            int32_t r = l + 1;
            int32_t s = (r < n && h[r].dist < h[l].dist) ? r : l;
            if (last.dist <= h[s].dist) break;
            h[i] = h[s];
            i = s;
        }
        h[i] = last;
    }
    return top;
}

#ifdef _WIN32
#define API __declspec(dllexport)
#else
#define API
#endif

API void td_dijkstra_bpr(
    int32_t n_nodes,
    const int32_t *indptr,
    const int32_t *indices,
    const float *t_free,
    const float *rho_eff,
    const float *tidal_eff,
    int32_t start_idx,
    double a_calib,
    double max_sec,
    const double *q_lut,
    const double *ts_lut,
    int32_t lut_len,
    double *dist_out
) {
    for (int32_t i = 0; i < n_nodes; ++i) {
        dist_out[i] = INFINITY;
    }
    if (start_idx < 0 || start_idx >= n_nodes) return;

    int32_t cap = 65536;
    HeapItem *heap = (HeapItem *)malloc((size_t)cap * sizeof(HeapItem));
    if (!heap) return;

    int32_t hsize = 0;
    dist_out[start_idx] = 0.0;
    heap_push(heap, &hsize, 0.0, start_idx);

    while (hsize > 0) {
        HeapItem cur = heap_pop(heap, &hsize);
        double d = cur.dist;
        int32_t u = cur.node;
        if (d > dist_out[u] || d > max_sec) continue;

        int32_t mi = (int32_t)(d * (1.0 / 60.0));
        if (mi >= lut_len) mi = lut_len - 1;
        double q = q_lut[mi];
        double ts = ts_lut[mi];

        int32_t a = indptr[u];
        int32_t b = indptr[u + 1];
        for (int32_t e = a; e < b; ++e) {
            double vc = (double)rho_eff[e] * q * (1.0 + ts * (double)tidal_eff[e]);
            if (vc < 0.0) vc = 0.0;
            double vc2 = vc * vc;
            double nd = d + (double)t_free[e] * (1.0 + a_calib * vc2 * vc2);
            int32_t v = indices[e];
            if (nd < dist_out[v] && nd <= max_sec) {
                dist_out[v] = nd;
                if (hsize >= cap) {
                    cap <<= 1;
                    HeapItem *nh = (HeapItem *)realloc(heap, (size_t)cap * sizeof(HeapItem));
                    if (!nh) { free(heap); return; }
                    heap = nh;
                }
                heap_push(heap, &hsize, nd, v);
            }
        }
    }
    free(heap);
}
