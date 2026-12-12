def source():
    from .build import HEADER
    image = '<span class="td2-logo-art">[[File:{{{文件}}}|link=|alt=]]</span>'
    return (HEADER + '<noinclude>信息卡 Logo 按原始像素尺寸显示，保留原图透明留白和文件地址。信息卡已显示名称，图片不重复替代文字。参数：文件。'
            '</noinclude><includeonly>{{#if:{{{文件|}}}|'
            + image + '}}</includeonly>\n')
