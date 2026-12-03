import json, struct, numpy as np
CT={5126:np.float32,5123:np.uint16,5125:np.uint32,5121:np.uint8}
NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
def load(p):
    d=open(p,'rb').read(); n=struct.unpack('<I',d[12:16])[0]; j=json.loads(d[20:20+n])
    bl=struct.unpack('<I',d[20+n:24+n])[0]; b=d[28+n:28+n+bl]; return j,b
def acc(j,b,i):
    a=j['accessors'][i]; bv=j['bufferViews'][a['bufferView']]
    dt=np.dtype(CT[a['componentType']]); nc=NC[a['type']]
    off=bv.get('byteOffset',0)+a.get('byteOffset',0); st=bv.get('byteStride',dt.itemsize*nc)
    raw=np.frombuffer(b,dtype=np.uint8,count=st*(a['count']-1)+dt.itemsize*nc,offset=off)
    out=np.lib.stride_tricks.as_strided(raw,shape=(a['count'],dt.itemsize*nc),strides=(st,1)).copy()
    arr=out.view(dt).reshape(a['count'],nc)
    if a.get('normalized') and dt!=np.float32: arr=arr.astype(np.float32)/np.iinfo(dt).max
    return arr

def q2m(q):
    x, y, z, w = q
    return np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)],
                     [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)],
                     [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])
def local(n):
    if 'matrix' in n: return np.array(n['matrix']).reshape(4, 4).T
    M = np.eye(4); s = n.get('scale', [1, 1, 1])
    M[:3, :3] = q2m(n.get('rotation', [0, 0, 0, 1])) @ np.diag(s)
    M[:3, 3] = n.get('translation', [0, 0, 0]); return M
def worlds(j):
    N = j['nodes']; par = {c: i for i, n in enumerate(N) for c in n.get('children', [])}
    W = {}
    def get(i):
        if i not in W: W[i] = (get(par[i]) if i in par else np.eye(4)) @ local(N[i])
        return W[i]
    for i in range(len(N)): get(i)
    return W
