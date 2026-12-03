"""Copy of the chart PDF with only the named layers (optional content groups) switched on.
Usage: python scripts/vfr_layer_pdf.py <in.pdf> <out.pdf> '<layer>|<layer>...'"""
import sys, pikepdf
src, out, keep = sys.argv[1], sys.argv[2], set(sys.argv[3].split('|'))
pdf = pikepdf.open(src)
oc = pdf.Root.OCProperties
names = {str(g.Name) for g in oc.OCGs}
missing = keep - names
if missing:
    sys.exit(f'no such layer: {missing}; the PDF has {sorted(names)}')
oc.D.OFF = pikepdf.Array([g for g in oc.OCGs if str(g.Name) not in keep])
oc.D.ON = pikepdf.Array([g for g in oc.OCGs if str(g.Name) in keep])
pdf.save(out)
