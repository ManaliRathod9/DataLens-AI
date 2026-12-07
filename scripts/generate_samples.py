"""Generate clearly labeled, invented research fixtures. No real participant data."""
import csv
from pathlib import Path
from openpyxl import Workbook
root = Path(__file__).resolve().parents[1] / 'data' / 'samples'
root.mkdir(parents=True, exist_ok=True)
headers = ['SyntheticID', 'TeacherDemographicsEducationAge30', 'TeacherDemographicsEducationAge36', 'TeacherDemographicsExperienceAge30', 'DoorOpeningLatencyVisit1', 'DoorOpeningLatencyVisit2', 'ChildBehaviorScoreBaseline', 'ChildBehaviorScoreFollowUp', 'PrimaryCaregiverCode', 'FatherEducation', 'MotherEducation', 'EmptyMeasure', 'ConstantSite', 'MixedField', 'Duplicate', 'Duplicate', 'ZeroIsValid', 'Ambiguous12']
rows = []
for i in range(1, 41):
    rows.append([f'SYNTH-{i:03d}', 12+i%7, 'NA' if i%4==0 else 12+i%7, i%16, round(i*.7,1), 'NULL' if i%3==0 else round(i*.9,1), i%13, '' if i%5==0 else i%14, 1+i%3, 12+i%8, 'N/A' if i%6==0 else 12+i%7, ['NA','NULL',' ', ''][i%4], 'Synthetic site A', 'review' if i%7==0 else str(i), i%3, i%5, 0 if i%2==0 else 1, -999 if i%10==0 else i])
with (root/'SYNTHETIC_research_demo.csv').open('w',newline='') as f:
    w=csv.writer(f);w.writerow(headers);w.writerows(rows)
book=Workbook();ws=book.active;ws.title='Baseline';ws.append(headers)
for row in rows: ws.append(row)
ws2=book.create_sheet('Follow-up');ws2.append(['SyntheticID','RevenueYear2025','RevenueYear2026'])
for i in range(1,11): ws2.append([f'SYNTH-{i:03d}',i*100, None if i%3==0 else i*120])
book.save(root/'SYNTHETIC_multi_sheet.xlsx')
with (root/'SYNTHETIC_codebook.csv').open('w',newline='') as f:
    w=csv.writer(f);w.writerow(['name','label','category','description','source'])
    w.writerow(['TeacherDemographicsEducationAge30','Synthetic teacher years of education','Teacher Demographics','Invented demo measure; age unit unspecified.','Synthetic demonstration dictionary'])
    w.writerow(['PrimaryCaregiverCode','Synthetic caregiver role code','Caregiver','1, 2, 3 have no established family relationship mapping.','Synthetic demonstration dictionary'])
(root/'README.md').write_text('# Synthetic demonstration files\nAll IDs and values are invented. Upload a file through My Datasets. The app does not auto-load demo data or treat these examples as actual research. Duplicate headers are intentional. Zero is valid. The -999 code is valid unless explicitly configured as missing.\n')
print(f'Generated {len(rows)} synthetic rows with {len(headers)} columns.')
