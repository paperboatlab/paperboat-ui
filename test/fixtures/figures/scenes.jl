# What drew test/fixtures/figures/*.json: run in a Julix session with JulixPlot, each figure's file copied from
# .julix/figures/<run>/ (1 lines.json, 2 bars.json, 3 fields.json, 4 surface.json). A call JulixPlot lacks prints why
# and the figure goes on without it. test/figure/scene.test.ts reads the files; UPDATE_SCENES=1 rewrites its snapshots.
using JulixPlot
x = collect(0.0:1.0:5.0); y = x .^ 2
try
  f = Figure(; size = (400, 300)); ax = Axis(f[1, 1]; title = "lines", xlabel = "x", ylabel = "y")
  lines!(ax, x, y; label = "lines"); scatter!(ax, x, y .+ 1; label = "scatter"); stairs!(ax, x, y .+ 2; label = "stairs")
  scatterlines!(ax, x, y .+ 3; label = "scatterlines"); stem!(ax, x, y .- 1; label = "stem")
  linesegments!(ax, [0.0, 1.0, 2.0, 3.0], [0.0, 1.0, 0.0, 1.0]; label = "segments")
  axislegend(ax); display(f)
catch e; println("fig1: ", e); end
try
  f = Figure(; size = (400, 300)); ax = Axis(f[1, 1]; title = "bars")
  try; barplot!(ax, x, y; label = "bars"); catch e; println("fig2 barplot!: ", sprint(showerror, e)[1:min(end, 120)]); end
  try; hist!(ax, [1.0, 2.0, 2.0, 3.0, 3.0, 3.0]; label = "hist"); catch e; println("fig2 hist!: ", sprint(showerror, e)[1:min(end, 120)]); end
  try; errorbars!(ax, x, y, fill(0.5, length(x))); catch e; println("fig2 errorbars!: ", sprint(showerror, e)[1:min(end, 120)]); end
  try; band!(ax, x, y .- 1, y .+ 1); catch e; println("fig2 band!: ", sprint(showerror, e)[1:min(end, 120)]); end
  try; hlines!(ax, [10.0]); catch e; println("fig2 hlines!: ", sprint(showerror, e)[1:min(end, 120)]); end
  try; vlines!(ax, [2.0]); catch e; println("fig2 vlines!: ", sprint(showerror, e)[1:min(end, 120)]); end
  try; ablines!(ax, 0.0, 1.0); catch e; println("fig2 ablines!: ", sprint(showerror, e)[1:min(end, 120)]); end
  try; poly!(ax, [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0)]); catch e; println("fig2 poly!: ", sprint(showerror, e)[1:min(end, 120)]); end
  try; text!(ax, 1.0, 1.0; text = "a"); catch e; println("fig2 text!: ", sprint(showerror, e)[1:min(end, 120)]); end
  try; area!(ax, x, y); catch e; println("fig2 area!: ", sprint(showerror, e)[1:min(end, 120)]); end
  try; series!(ax, x, [y y .+ 1]'); catch e; println("fig2 series!: ", sprint(showerror, e)[1:min(end, 120)]); end
  try; annotation!(ax, 1.0, 1.0, 2.0, 2.0; text = "here"); catch e; println("fig2 annotation!: ", sprint(showerror, e)[1:min(end, 120)]); end
  display(f)
catch e; println("fig2: ", e); end
try
  f = Figure(; size = (400, 300)); ax = Axis(f[1, 1]; title = "fields")
  z = [sin(a) * cos(b) for a in 1:4, b in 1:3]
  hm = heatmap!(ax, 1:4, 1:3, z); contour!(ax, 1:4, 1:3, z); Colorbar(f[1, 2], hm)
  try; ax2 = Axis(f[2, 1]); contourf!(ax2, 1:4, 1:3, z); image!(ax2, 0..1, 0..1, rand(3, 3)); catch e; println("fig3b: ", sprint(showerror, e)[1:min(end, 200)]); end
  display(f)
catch e; println("fig3: ", e); end
try
  f = Figure(; size = (400, 300)); ax = Axis3(f[1, 1]; title = "3d")
  xs = 1.0:3.0; surface!(ax, xs, xs, [a * b for a in xs, b in xs]); scatter!(ax, [1.0, 2.0], [1.0, 2.0], [1.0, 2.0])
  display(f)
catch e; println("fig4: ", e); end
