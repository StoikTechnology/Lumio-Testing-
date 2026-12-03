from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from reportlab.lib import colors
def slip(path, start, end, paydate, ytd):
    ytd_ord, ytd_ot, ytd_gross, ytd_tax, ytd_net, ytd_super = ytd
    c = canvas.Canvas(path, pagesize=A4); W, H = A4
    c.setFillColor(colors.HexColor('#1f2937')); c.rect(0, H-90, W, 90, fill=1, stroke=0)
    c.setFillColor(colors.white); c.setFont('Helvetica-Bold', 16); c.drawString(40, H-45, 'ACME Logistics Pty Ltd')
    c.setFont('Helvetica', 9); c.drawString(40, H-62, 'ABN 12 345 678 901   ·   Level 4, 100 Eagle St, Brisbane QLD 4000')
    c.setFont('Helvetica-Bold', 20); c.drawRightString(W-40, H-50, 'PAYSLIP')
    c.setFillColor(colors.black); y = H-125; c.setFont('Helvetica', 10)
    for l, r in [('Employee: Jane Smith', 'Employee ID: 10234'), ('Employment Type: Full-time', 'Pay Frequency: Fortnightly'), (f'Pay Period: {start} - {end}', f'Pay Date: {paydate}')]:
        c.drawString(40, y, l); c.drawString(320, y, r); y -= 18
    y -= 14; cols = [40, 250, 320, 400, 490]
    c.setFillColor(colors.HexColor('#f3f4f6')); c.rect(34, y-6, W-68, 20, fill=1, stroke=0); c.setFillColor(colors.black)
    c.setFont('Helvetica-Bold', 10)
    for x, h in zip(cols, ['Earnings', 'Hours', 'Rate', 'This Pay', 'YTD']): c.drawString(x, y, h)
    y -= 22
    rows = [('Ordinary Hours','76.00','55.00','4,180.00',ytd_ord,False),('Overtime 1.5x','4.00','82.50','330.00',ytd_ot,False),None,
            ('Gross Pay','','','4,510.00',ytd_gross,True),('PAYG Tax Withheld','','','1,079.00',ytd_tax,False),('Net Pay','','','3,431.00',ytd_net,True),None,
            ('Superannuation (12%) — AustralianSuper','','','501.60',ytd_super,False)]
    for r in rows:
        if r is None: y -= 8; continue
        c.setFont('Helvetica-Bold' if r[5] else 'Helvetica', 10)
        for x, v in zip(cols, r[:5]):
            if v: c.drawString(x, y, v)
        y -= 18
    c.setFont('Helvetica', 8); c.setFillColor(colors.grey)
    c.drawString(40, 60, 'SAMPLE DOCUMENT — fictitious employer and employee for testing Anika payslip extraction.')
    c.save()
# 4,510/fortnight → ≈ $117k p.a. YTD consistent with ~75 and ~61 days into FY.
slip('public/samples/payslip-sample-1.pdf','31/08/2026','13/09/2026','17/09/2026',('22,410.00','1,770.00','24,180.00','5,785.00','18,395.00','2,689.00'))
slip('public/samples/payslip-sample-2.pdf','17/08/2026','30/08/2026','03/09/2026',('18,240.00','1,420.00','19,660.00','4,705.00','14,955.00','2,189.00'))
print('ok')
