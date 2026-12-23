import sys; from PIL import Image, ImageDraw
n=sys.argv[2:]; c=int(sys.argv[1]); I=[Image.open(f'tools/out/{x}.png').convert('RGB') for x in n]; w=1900//c; h=int(w*I[0].height/I[0].width); S=Image.new('RGB',(w*c,h*((len(I)+c-1)//c)))
for i,m in enumerate(I): m=m.resize((w,h),Image.LANCZOS); ImageDraw.Draw(m).text((6,4),n[i],fill=(255,255,0)); S.paste(m,((i%c)*w,(i//c)*h))
S.save('tools/out/sheet.png')
